using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Nexo.ProfileHost.Core;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Bridge;

/// <summary>
/// Host de Chrome Native Messaging (un proceso liviano por perfil conectado).
/// Lee mensajes con cabecera de 4 bytes little-endian desde stdin, inyecta
/// el extensionId verificado y el PID real del navegador padre, y puentea
/// bidireccionalmente con el Coordinador único por Named Pipe seguro.
/// </summary>
internal static class Program
{
    private static readonly object StdoutSync = new();

    public static async Task<int> Main(string[] args)
    {
        string verifiedExtensionId = ExtractExtensionIdFromArgs(args);
        uint currentPid = (uint)Environment.ProcessId;
        var ancestor = Win32WindowController.FindAncestorBrowserProcess(currentPid);
        uint browserPid = ancestor?.ProcessId ?? 0;
        string browserName = ancestor?.ProcessName ?? "chrome.exe";

        string pipeName = PipeSecurityHelper.BuildUserScopedPipeName(ProfileManagerConstants.PipeBaseName);

        using var cts = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            cts.Cancel();
        };

        NamedPipeClientStream? pipeClient = await ConnectOrLaunchCoordinatorAsync(pipeName, cts.Token);
        if (pipeClient is null)
        {
            WriteNativeMessage(new OutgoingEnvelope
            {
                Type = "error",
                Ok = false,
                Code = "COORDINATOR_UNAVAILABLE",
                Message = "No fue posible iniciar ni conectar con el Coordinador local de perfiles."
            });
            return 1;
        }

        await using (pipeClient)
        {
            using var pipeReader = new StreamReader(pipeClient, Encoding.UTF8, false, 8192, leaveOpen: true);
            await using var pipeWriter = new StreamWriter(pipeClient, Encoding.UTF8, 8192, leaveOpen: true) { AutoFlush = true };
            var writeLock = new SemaphoreSlim(1, 1);

            // Hilo receptor: Coordinador -> Chrome (stdout)
            var pumpPipeToChrome = Task.Run(async () =>
            {
                try
                {
                    while (!cts.IsCancellationRequested && pipeClient.IsConnected)
                    {
                        string? line = await pipeReader.ReadLineAsync(cts.Token);
                        if (line is null)
                        {
                            break;
                        }

                        if (!string.IsNullOrWhiteSpace(line))
                        {
                            WriteNativeRawJson(line);
                        }
                    }
                }
                catch (OperationCanceledException)
                {
                    // Cierre normal
                }
                catch
                {
                    // El Coordinador se desconectó; el Service Worker reconectará automáticamente
                }
                finally
                {
                    cts.Cancel();
                }
            }, cts.Token);

            // Hilo principal: Chrome (stdin) -> Coordinador
            try
            {
                using Stream stdin = Console.OpenStandardInput();
                while (!cts.IsCancellationRequested)
                {
                    string? rawJson = await ReadNativeMessageAsync(stdin, cts.Token);
                    if (rawJson is null)
                    {
                        break;
                    }

                    string enrichedJson = EnrichAndVerifyMetadata(rawJson, verifiedExtensionId, browserPid, browserName);

                    await writeLock.WaitAsync(cts.Token);
                    try
                    {
                        await pipeWriter.WriteLineAsync(enrichedJson);
                    }
                    finally
                    {
                        writeLock.Release();
                    }
                }
            }
            catch (OperationCanceledException)
            {
                // Salida limpia
            }
            catch
            {
                // Fin de canal stdin o cierre de Chrome
            }
            finally
            {
                cts.Cancel();
            }

            try
            {
                await pumpPipeToChrome.WaitAsync(TimeSpan.FromSeconds(1));
            }
            catch
            {
                // Ignorar timeout de cierre
            }
        }

        return 0;
    }

    private static string ExtractExtensionIdFromArgs(string[] args)
    {
        foreach (string arg in args)
        {
            if (arg.StartsWith("chrome-extension://", StringComparison.OrdinalIgnoreCase))
            {
                string trimmed = arg["chrome-extension://".Length..].TrimEnd('/');
                int slash = trimmed.IndexOf('/');
                return slash > 0 ? trimmed[..slash] : trimmed;
            }
        }

        return string.Empty;
    }

    private static string EnrichAndVerifyMetadata(
        string rawJson,
        string verifiedExtensionId,
        uint browserPid,
        string browserName)
    {
        try
        {
            var node = JsonNode.Parse(rawJson)?.AsObject();
            if (node is null)
            {
                return rawJson;
            }

            // Si Chrome suministró el origen en args, prevalece siempre sobre el valor declarado en el payload
            if (!string.IsNullOrWhiteSpace(verifiedExtensionId))
            {
                node["extensionId"] = verifiedExtensionId;
            }

            if (browserPid > 0)
            {
                node["browserPid"] = browserPid;
                node["browserName"] = browserName;
            }

            return node.ToJsonString();
        }
        catch
        {
            return rawJson;
        }
    }

    private static async Task<NamedPipeClientStream?> ConnectOrLaunchCoordinatorAsync(string pipeName, CancellationToken ct)
    {
        var firstAttempt = await TryConnectPipeAsync(pipeName, 600, ct);
        if (firstAttempt is not null)
        {
            return firstAttempt;
        }

        TryStartCoordinatorExecutable();

        for (int attempt = 0; attempt < 15 && !ct.IsCancellationRequested; attempt++)
        {
            await Task.Delay(250, ct);
            var client = await TryConnectPipeAsync(pipeName, 500, ct);
            if (client is not null)
            {
                return client;
            }
        }

        return null;
    }

    private static async Task<NamedPipeClientStream?> TryConnectPipeAsync(string pipeName, int timeoutMs, CancellationToken ct)
    {
        var client = PipeSecurityHelper.CreateSecureClient(pipeName);
        try
        {
            await client.ConnectAsync(timeoutMs, ct);
            return client;
        }
        catch
        {
            await client.DisposeAsync();
            return null;
        }
    }

    private static void TryStartCoordinatorExecutable()
    {
        try
        {
            string baseDir = AppContext.BaseDirectory;
            string[] candidates =
            [
                Path.Combine(baseDir, "Nexo.ProfileHost.Coordinator.exe"),
                Path.GetFullPath(Path.Combine(baseDir, "..", "..", "..", "..", "Nexo.ProfileHost.Coordinator", "bin", "Release", "net8.0-windows", "Nexo.ProfileHost.Coordinator.exe"))
            ];

            string? coordinatorExe = candidates.FirstOrDefault(File.Exists);
            if (string.IsNullOrEmpty(coordinatorExe))
            {
                return;
            }

            Process.Start(new ProcessStartInfo
            {
                FileName = coordinatorExe,
                Arguments = "--tray",
                UseShellExecute = false,
                CreateNoWindow = true,
                WorkingDirectory = Path.GetDirectoryName(coordinatorExe) ?? baseDir
            });
        }
        catch
        {
            // El bucle de reintentos gestionará el error si no pudo iniciarse
        }
    }

    private static async Task<string?> ReadNativeMessageAsync(Stream stdin, CancellationToken ct)
    {
        byte[] lengthHeader = new byte[4];
        int headerRead = await ReadExactAsync(stdin, lengthHeader, ct);
        if (headerRead == 0)
        {
            return null;
        }

        if (headerRead < 4)
        {
            return null;
        }

        int payloadLength = BinaryPrimitives.ReadInt32LittleEndian(lengthHeader);
        if (payloadLength <= 0 || payloadLength > ProfileManagerConstants.MaxMessageBytes)
        {
            return null;
        }

        byte[] payload = new byte[payloadLength];
        int bodyRead = await ReadExactAsync(stdin, payload, ct);
        if (bodyRead < payloadLength)
        {
            return null;
        }

        return Encoding.UTF8.GetString(payload);
    }

    private static async Task<int> ReadExactAsync(Stream stream, byte[] buffer, CancellationToken ct)
    {
        int totalRead = 0;
        while (totalRead < buffer.Length)
        {
            int read = await stream.ReadAsync(buffer.AsMemory(totalRead, buffer.Length - totalRead), ct);
            if (read == 0)
            {
                return totalRead;
            }

            totalRead += read;
        }

        return totalRead;
    }

    private static void WriteNativeMessage(OutgoingEnvelope envelope)
    {
        string json = JsonSerializer.Serialize(envelope);
        WriteNativeRawJson(json);
    }

    private static void WriteNativeRawJson(string json)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(json);
        if (bytes.Length == 0 || bytes.Length > ProfileManagerConstants.MaxMessageBytes)
        {
            return;
        }

        byte[] header = new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(header, bytes.Length);

        lock (StdoutSync)
        {
            using Stream stdout = Console.OpenStandardOutput();
            stdout.Write(header, 0, 4);
            stdout.Write(bytes, 0, bytes.Length);
            stdout.Flush();
        }
    }
}
