using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Windows.Forms;
using Nexo.ProfileHost.Core;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Coordinator;

internal static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        // Modo 1: recuperación independiente de emergencia (--recover)
        if (args.Any(a => string.Equals(a, "--recover", StringComparison.OrdinalIgnoreCase)))
        {
            ProfileCoordinatorEngine.RecoverStandaloneFromDisk();
            return 0;
        }

        // Modo 2: verificación rápida de salud del Coordinador en ejecución (--healthcheck)
        if (args.Any(a => string.Equals(a, "--healthcheck", StringComparison.OrdinalIgnoreCase)))
        {
            return RunHealthCheckAsync().GetAwaiter().GetResult();
        }

        string sid = PipeSecurityHelper.GetCurrentUserSid().Replace('-', '_');
        string mutexName = $@"Local\NexoProfileManagerCoordinator_{sid}";

        using var singleInstanceMutex = new Mutex(true, mutexName, out bool isFirstInstance);
        if (!isFirstInstance)
        {
            // Evitar procesos duplicados innecesarios: ya existe un Coordinador activo para este usuario.
            return 0;
        }

        var store = new LocalStateStore();
        var logger = new SanitizedLogger(store.DataDirectory);
        var windowController = new Win32WindowControllerAdapter();
        var autostart = new WindowsAutostartManager(Environment.ProcessPath);
        var engine = new ProfileCoordinatorEngine(windowController, store, autostart, logger, requireAllowlist: true);

        AppDomain.CurrentDomain.UnhandledException += (_, _) =>
        {
            try
            {
                engine.RestoreAllWindows("UNHANDLED_EXCEPTION");
            }
            catch
            {
                // Último recurso
            }
        };

        string pipeName = PipeSecurityHelper.BuildUserScopedPipeName(ProfileManagerConstants.PipeBaseName);
        var pipeServer = new PipeServerHost(pipeName, engine, logger);

        ApplicationConfiguration.Initialize();
        using var trayContext = new TrayApplicationContext(engine, pipeServer, logger);

        Application.ApplicationExit += (_, _) => trayContext.ExitGracefully("APPLICATION_EXIT");
        Application.Run(trayContext);

        return 0;
    }

    private static async Task<int> RunHealthCheckAsync()
    {
        string pipeName = PipeSecurityHelper.BuildUserScopedPipeName(ProfileManagerConstants.PipeBaseName);
        try
        {
            await using var client = PipeSecurityHelper.CreateSecureClient(pipeName);
            await client.ConnectAsync(2000);
            await using var writer = new StreamWriter(client, Encoding.UTF8, 4096, leaveOpen: true) { AutoFlush = true };
            using var reader = new StreamReader(client, Encoding.UTF8, false, 4096, leaveOpen: true);

            await writer.WriteLineAsync(JsonSerializer.Serialize(new IncomingCommand
            {
                Type = "ping",
                RequestId = "healthcheck"
            }));

            string? reply = await reader.ReadLineAsync();
            if (string.IsNullOrWhiteSpace(reply))
            {
                return 2;
            }

            var envelope = JsonSerializer.Deserialize<OutgoingEnvelope>(reply);
            return envelope?.Ok == true && envelope.Code == "PONG" ? 0 : 3;
        }
        catch
        {
            return 1;
        }
    }
}
