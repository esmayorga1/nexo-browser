using System.Collections.Concurrent;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using Nexo.ProfileHost.Core;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Coordinator;

/// <summary>
/// Servidor local de Named Pipes con ACL estricta (PipeOptions.CurrentUserOnly +
/// verificación de SID por proceso cliente) y difusión basada en eventos.
/// </summary>
internal sealed class PipeServerHost : IAsyncDisposable
{
    private sealed class ClientSession : IAsyncDisposable
    {
        public string Id { get; } = Guid.NewGuid().ToString("N");
        public string? InstallationId { get; set; }
        public required NamedPipeServerStream Pipe { get; init; }
        public required StreamWriter Writer { get; init; }
        public SemaphoreSlim WriteLock { get; } = new(1, 1);

        public async Task SendAsync(string jsonLine, CancellationToken ct)
        {
            if (!Pipe.IsConnected)
            {
                return;
            }

            await WriteLock.WaitAsync(ct);
            try
            {
                if (Pipe.IsConnected)
                {
                    await Writer.WriteLineAsync(jsonLine);
                }
            }
            finally
            {
                WriteLock.Release();
            }
        }

        public async ValueTask DisposeAsync()
        {
            WriteLock.Dispose();
            try
            {
                await Writer.DisposeAsync();
            }
            catch
            {
                // Ignorar
            }

            try
            {
                await Pipe.DisposeAsync();
            }
            catch
            {
                // Ignorar
            }
        }
    }

    private readonly string _pipeName;
    private readonly ProfileCoordinatorEngine _engine;
    private readonly SanitizedLogger _logger;
    private readonly ConcurrentDictionary<string, ClientSession> _sessions = new();
    private readonly CancellationTokenSource _cts = new();
    private Task? _acceptLoop;

    public PipeServerHost(string pipeName, ProfileCoordinatorEngine engine, SanitizedLogger logger)
    {
        _pipeName = pipeName;
        _engine = engine;
        _logger = logger;
        _engine.StateChanged += OnEngineStateChanged;
    }

    public void Start()
    {
        _acceptLoop = Task.Run(() => AcceptLoopAsync(_cts.Token), _cts.Token);
    }

    private async Task AcceptLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            NamedPipeServerStream? server = null;
            try
            {
                server = PipeSecurityHelper.CreateSecureServer(_pipeName);
                await server.WaitForConnectionAsync(ct);

                var connectedPipe = server;
                server = null; // Propiedad transferida al manejador de sesión
                _ = Task.Run(() => HandleClientAsync(connectedPipe, ct), ct);
            }
            catch (OperationCanceledException)
            {
                if (server is not null)
                {
                    await server.DisposeAsync();
                }

                break;
            }
            catch (Exception ex)
            {
                if (server is not null)
                {
                    await server.DisposeAsync();
                }

                _logger.Warn("PIPE_ACCEPT_RETRY", $"error={ex.GetType().Name}");
                await Task.Delay(200, ct);
            }
        }
    }

    private async Task HandleClientAsync(NamedPipeServerStream pipe, CancellationToken ct)
    {
        if (!PipeSecurityHelper.VerifyClientBelongsToCurrentUser(pipe, out uint clientPid))
        {
            _logger.Warn("PIPE_CLIENT_REJECTED_SID", $"pid={clientPid}");
            await pipe.DisposeAsync();
            return;
        }

        using var reader = new StreamReader(pipe, Encoding.UTF8, false, 8192, leaveOpen: true);
        var writer = new StreamWriter(pipe, Encoding.UTF8, 8192, leaveOpen: true) { AutoFlush = true };
        var session = new ClientSession { Pipe = pipe, Writer = writer };
        _sessions[session.Id] = session;

        try
        {
            while (!ct.IsCancellationRequested && pipe.IsConnected)
            {
                string? line = await reader.ReadLineAsync(ct);
                if (line is null)
                {
                    break;
                }

                if (string.IsNullOrWhiteSpace(line))
                {
                    continue;
                }

                if (Encoding.UTF8.GetByteCount(line) > ProfileManagerConstants.MaxMessageBytes)
                {
                    await session.SendAsync(JsonSerializer.Serialize(new OutgoingEnvelope
                    {
                        Type = "error",
                        Ok = false,
                        Code = "MESSAGE_TOO_LARGE",
                        Message = "Mensaje excede el límite permitido."
                    }), ct);
                    continue;
                }

                IncomingCommand? command;
                try
                {
                    command = JsonSerializer.Deserialize<IncomingCommand>(line);
                }
                catch
                {
                    await session.SendAsync(JsonSerializer.Serialize(new OutgoingEnvelope
                    {
                        Type = "error",
                        Ok = false,
                        Code = "INVALID_JSON",
                        Message = "JSON inválido."
                    }), ct);
                    continue;
                }

                if (command is null)
                {
                    continue;
                }

                if (!string.IsNullOrWhiteSpace(command.InstallationId) && command.Type != "ping")
                {
                    session.InstallationId = command.InstallationId;
                }

                OutgoingEnvelope reply = _engine.ProcessCommand(command);
                await session.SendAsync(JsonSerializer.Serialize(reply), ct);
            }
        }
        catch (OperationCanceledException)
        {
            // Cierre limpio
        }
        catch (IOException)
        {
            // Cliente desconectado
        }
        catch (Exception ex)
        {
            _logger.Warn("PIPE_CLIENT_ERROR", $"error={ex.GetType().Name}");
        }
        finally
        {
            _sessions.TryRemove(session.Id, out _);
            string? disconnectedInstallId = session.InstallationId;
            await session.DisposeAsync();

            if (!string.IsNullOrWhiteSpace(disconnectedInstallId))
            {
                bool stillHasAnotherSession = _sessions.Values.Any(s =>
                    string.Equals(s.InstallationId, disconnectedInstallId, StringComparison.Ordinal));
                if (!stillHasAnotherSession)
                {
                    _engine.HandleClientDisconnected(disconnectedInstallId);
                }
            }
        }
    }

    private void OnEngineStateChanged(HostStateSnapshot snapshot)
    {
        if (_sessions.IsEmpty)
        {
            return;
        }

        string payload = JsonSerializer.Serialize(new OutgoingEnvelope
        {
            Type = "state_snapshot",
            Ok = true,
            Code = "STATE_SYNC",
            Message = "Estado actualizado.",
            Snapshot = snapshot
        });

        foreach (var session in _sessions.Values)
        {
            _ = Task.Run(async () =>
            {
                try
                {
                    await session.SendAsync(payload, _cts.Token);
                }
                catch
                {
                    // La sesión será limpiada en su bucle lector
                }
            });
        }
    }

    public async ValueTask DisposeAsync()
    {
        _engine.StateChanged -= OnEngineStateChanged;
        _cts.Cancel();

        foreach (var session in _sessions.Values)
        {
            await session.DisposeAsync();
        }

        _sessions.Clear();

        if (_acceptLoop is not null)
        {
            try
            {
                await _acceptLoop.WaitAsync(TimeSpan.FromSeconds(1));
            }
            catch
            {
                // Ignorar
            }
        }

        _cts.Dispose();
    }
}
