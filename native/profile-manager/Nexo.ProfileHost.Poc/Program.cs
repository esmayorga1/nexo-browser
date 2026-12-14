using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Poc;

internal static class Program
{
    private sealed record PocMessage(string Type, string InstallationId, string ExtensionId, string? TargetProfileId = null);
    private sealed record PocReply(bool Ok, string Code, string Message, int ConnectedProfiles = 0);
    private sealed record RecoverySnapshot(DateTimeOffset SavedAtUtc, List<SavedWindowPlacement> HiddenWindows);

    private const string AuthorizedExtensionId = "nexo-poc-authorized-extension-id";

    public static async Task<int> Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;

        // Modo de recuperación independiente para validar fallo del componente nativo
        if (args.Length >= 2 && string.Equals(args[0], "--recover", StringComparison.OrdinalIgnoreCase))
        {
            return RunExternalRecovery(args[1]);
        }

        Console.WriteLine("=== NEXO PROFILE MANAGER — PRUEBA DE CONCEPTO (WINDOWS / .NET 8 / WIN32) ===");
        Console.WriteLine($"Fecha UTC: {DateTimeOffset.UtcNow:O}");
        Console.WriteLine($"Usuario SID: {PipeSecurityHelper.GetCurrentUserSid()}");
        Console.WriteLine();

        bool allPassed = true;

        // 1. Prueba de comunicación segura entre dos instalaciones mediante Named Pipes
        bool ipcOk = await RunNamedPipeMultiProfileTestAsync();
        allPassed &= ipcOk;

        // 2..7. Pruebas reales contra dos perfiles de Google Chrome en entorno temporal aislado
        bool chromeOk = await RunLiveChromeWindowControlTestAsync();
        allPassed &= chromeOk;

        Console.WriteLine();
        Console.WriteLine(allPassed
            ? "RESULTADO GLOBAL POC: EXITO (todos los criterios verificados)"
            : "RESULTADO GLOBAL POC: CON OBSERVACIONES / FALLOS");

        return allPassed ? 0 : 1;
    }

    private static int RunExternalRecovery(string snapshotPath)
    {
        var controller = new Win32WindowController();
        if (!File.Exists(snapshotPath))
        {
            Console.Error.WriteLine($"[RECOVER] No existe el archivo de respaldo: {snapshotPath}");
            return 2;
        }

        var json = File.ReadAllText(snapshotPath);
        var snapshot = JsonSerializer.Deserialize<RecoverySnapshot>(json);
        if (snapshot is null || snapshot.HiddenWindows.Count == 0)
        {
            Console.WriteLine("[RECOVER] No habia ventanas ocultas pendientes.");
            return 0;
        }

        int restored = 0;
        foreach (var saved in snapshot.HiddenWindows)
        {
            var res = controller.RestoreVisibilityOnly(saved.Hwnd, saved);
            Console.WriteLine($"[RECOVER] HWND=0x{saved.Hwnd:X} -> {res.Code} ({res.Success})");
            if (res.Success)
            {
                restored++;
            }
        }

        Console.WriteLine($"[RECOVER] Total restauradas: {restored}/{snapshot.HiddenWindows.Count}");
        return restored == snapshot.HiddenWindows.Count ? 0 : 3;
    }

    private static async Task<bool> RunNamedPipeMultiProfileTestAsync()
    {
        Console.WriteLine("[PRUEBA 1] Comunicacion Named Pipe segura entre dos perfiles + rechazo no autorizado");
        string pipeName = PipeSecurityHelper.BuildUserScopedPipeName($"nexo-poc-{Guid.NewGuid():N}");
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var registeredProfiles = new HashSet<string>(StringComparer.Ordinal);
        int rejectedCount = 0;

        async Task HandleOneClientAsync()
        {
            await using var server = PipeSecurityHelper.CreateSecureServer(pipeName, 4);
            await server.WaitForConnectionAsync(cts.Token);

            bool sameUser = PipeSecurityHelper.VerifyClientBelongsToCurrentUser(server, out uint clientPid);
            using var reader = new StreamReader(server, Encoding.UTF8, false, 4096, leaveOpen: true);
            await using var writer = new StreamWriter(server, Encoding.UTF8, 4096, leaveOpen: true) { AutoFlush = true };

            string? line = await reader.ReadLineAsync(cts.Token);
            if (!sameUser || string.IsNullOrWhiteSpace(line))
            {
                await writer.WriteLineAsync(JsonSerializer.Serialize(new PocReply(false, "UNAUTHORIZED_USER", "Cliente no pertenece al usuario actual.")));
                return;
            }

            var msg = JsonSerializer.Deserialize<PocMessage>(line);
            if (msg is null || !string.Equals(msg.ExtensionId, AuthorizedExtensionId, StringComparison.Ordinal))
            {
                Interlocked.Increment(ref rejectedCount);
                await writer.WriteLineAsync(JsonSerializer.Serialize(new PocReply(false, "UNAUTHORIZED_EXTENSION", "Extension no autorizada.")));
                return;
            }

            int count;
            lock (registeredProfiles)
            {
                if (msg.Type == "register")
                {
                    registeredProfiles.Add(msg.InstallationId);
                }

                count = registeredProfiles.Count;
            }

            await writer.WriteLineAsync(JsonSerializer.Serialize(new PocReply(
                true,
                msg.Type == "switch" ? "SWITCH_ACCEPTED" : "REGISTERED",
                $"PID cliente verificado={clientPid}",
                count)));
        }

        var serverTasks = new[]
        {
            Task.Run(HandleOneClientAsync, cts.Token),
            Task.Run(HandleOneClientAsync, cts.Token),
            Task.Run(HandleOneClientAsync, cts.Token),
            Task.Run(HandleOneClientAsync, cts.Token)
        };

        await Task.Delay(120, cts.Token);

        static async Task<PocReply?> SendClientAsync(string pipe, PocMessage payload, CancellationToken ct)
        {
            await using var client = PipeSecurityHelper.CreateSecureClient(pipe);
            await client.ConnectAsync(5000, ct);
            await using var writer = new StreamWriter(client, Encoding.UTF8, 4096, leaveOpen: true) { AutoFlush = true };
            using var reader = new StreamReader(client, Encoding.UTF8, false, 4096, leaveOpen: true);
            await writer.WriteLineAsync(JsonSerializer.Serialize(payload));
            string? response = await reader.ReadLineAsync(ct);
            return string.IsNullOrWhiteSpace(response) ? null : JsonSerializer.Deserialize<PocReply>(response);
        }

        var r1 = await SendClientAsync(pipeName, new PocMessage("register", "inst-perfil-A", AuthorizedExtensionId), cts.Token);
        var r2 = await SendClientAsync(pipeName, new PocMessage("register", "inst-perfil-B", AuthorizedExtensionId), cts.Token);
        var rBad = await SendClientAsync(pipeName, new PocMessage("register", "inst-maliciosa", "extension-no-autorizada"), cts.Token);
        var rSwitch = await SendClientAsync(pipeName, new PocMessage("switch", "inst-perfil-A", AuthorizedExtensionId, "inst-perfil-B"), cts.Token);

        await Task.WhenAll(serverTasks);

        bool ok = r1?.Ok == true
            && r2?.Ok == true
            && r2.ConnectedProfiles == 2
            && rBad?.Ok == false
            && rBad.Code == "UNAUTHORIZED_EXTENSION"
            && rejectedCount == 1
            && rSwitch?.Ok == true
            && rSwitch.Code == "SWITCH_ACCEPTED";

        Console.WriteLine($"  - Perfil A registrado: {r1?.Ok} ({r1?.Code}, {r1?.Message})");
        Console.WriteLine($"  - Perfil B registrado: {r2?.Ok} ({r2?.Code}, conectados={r2?.ConnectedProfiles})");
        Console.WriteLine($"  - Extension no autorizada rechazada: {rBad?.Ok == false} ({rBad?.Code})");
        Console.WriteLine($"  - Comando de cambio manual aceptado: {rSwitch?.Ok} ({rSwitch?.Code})");
        Console.WriteLine($"  -> Estado PRUEBA 1: {(ok ? "PASS" : "FAIL")}");
        Console.WriteLine();
        return ok;
    }

    private static async Task<bool> RunLiveChromeWindowControlTestAsync()
    {
        Console.WriteLine("[PRUEBAS 2-7] Control real de ventanas de Google Chrome con 2 perfiles aislados");
        string? chromePath = FindChromeExecutable();
        if (chromePath is null)
        {
            Console.WriteLine("  - ERROR: No se encontro chrome.exe en rutas estandar.");
            return false;
        }

        string tempRoot = Path.Combine(Path.GetTempPath(), $"nexo-poc-chrome-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempRoot);
        string snapshotPath = Path.Combine(tempRoot, "poc-managed-windows.json");

        var controller = new Win32WindowController();
        var launchedProcesses = new List<Process>();
        uint? pocBrowserPid = null;

        try
        {
            var existingHwnds = controller.EnumerateBrowserWindows(includeHidden: true)
                .Select(w => w.Hwnd)
                .ToHashSet();

            // Lanzar Perfil A y Perfil B dentro del MISMO --user-data-dir temporal
            // para reproducir fielmente el escenario real de Chrome: 1 unico PID navegador, 2 perfiles distintos.
            string pageA = "data:text/html;charset=utf-8,%3Ctitle%3EPoc%20A%3C/title%3E%3Ch1%3EPerfil%20A%3C/h1%3E";
            string pageB = "data:text/html;charset=utf-8,%3Ctitle%3EPoc%20B%3C/title%3E%3Ch1%3EPerfil%20B%3C/h1%3E";

            var procA = StartChromeProfile(chromePath, tempRoot, "ProfilePocA", 80, 80, 760, 560, pageA);
            launchedProcesses.Add(procA);

            NativeWindowInfo? winA = await WaitForNewWindowAsync(controller, existingHwnds, null, TimeSpan.FromSeconds(15));
            if (winA is null)
            {
                Console.WriteLine("  - FAIL: No aparecio la ventana del Perfil A.");
                return false;
            }

            pocBrowserPid = winA.ProcessId;
            existingHwnds.Add(winA.Hwnd);

            // Lanzar Perfil B en el mismo User Data dir con geometria diferente (sin depender del titulo)
            var procB = StartChromeProfile(chromePath, tempRoot, "ProfilePocB", 460, 140, 820, 600, pageB);
            launchedProcesses.Add(procB);

            NativeWindowInfo? winB = await WaitForNewWindowAsync(controller, existingHwnds, pocBrowserPid, TimeSpan.FromSeconds(15));
            if (winB is null)
            {
                Console.WriteLine("  - FAIL: No aparecio la ventana del Perfil B.");
                return false;
            }

            // PRUEBA 2: Identificacion inequivoca NO basada en titulos
            bool sameSharedPid = winA.ProcessId == winB.ProcessId;
            bool distinctHwnds = winA.Hwnd != winB.Hwnd;
            bool distinctGeometry = Math.Abs(winA.Left - winB.Left) > 50 || Math.Abs(winA.Width - winB.Width) > 20;
            Console.WriteLine($"  [2] Identificacion sin titulos:");
            Console.WriteLine($"      - Ventana A: HWND=0x{winA.Hwnd:X}, PID={winA.ProcessId}, Rect=({winA.Left},{winA.Top},{winA.Width}x{winA.Height}), DPI={winA.Dpi}, Monitor=0x{winA.MonitorHandle:X}");
            Console.WriteLine($"      - Ventana B: HWND=0x{winB.Hwnd:X}, PID={winB.ProcessId}, Rect=({winB.Left},{winB.Top},{winB.Width}x{winB.Height}), DPI={winB.Dpi}, Monitor=0x{winB.MonitorHandle:X}");
            Console.WriteLine($"      - Mismo PID navegador (escenario real Chrome multiprofil): {sameSharedPid}");
            Console.WriteLine($"      - HWNDs distintos y geometria correlacionable: {distinctHwnds && distinctGeometry}");

            int taskbarBefore = controller.EnumerateBrowserWindows(pocBrowserPid, includeHidden: false)
                .Count(w => w.IsTaskbarVisible);
            Console.WriteLine($"  [3-4] Iconos en barra de tareas para PID {pocBrowserPid} ANTES de ocultar: {taskbarBefore}");

            // PRUEBA 3 y 4: Ocultar Perfil A y comprobar reduccion de iconos en barra de tareas
            var hideResult = controller.HideWindow(winA.Hwnd);
            await Task.Delay(250);
            bool aHidden = !controller.IsWindowVisible(winA.Hwnd) && !controller.IsWindowShownInTaskbar(winA.Hwnd);
            bool bStillVisible = controller.IsWindowVisible(winB.Hwnd) && controller.IsWindowShownInTaskbar(winB.Hwnd);
            int taskbarAfterHide = controller.EnumerateBrowserWindows(pocBrowserPid, includeHidden: false)
                .Count(w => w.IsTaskbarVisible);

            Console.WriteLine($"      - HideWindow(A): {hideResult.Success} ({hideResult.Code})");
            Console.WriteLine($"      - Ventana A oculta y fuera de barra de tareas: {aHidden}");
            Console.WriteLine($"      - Ventana B permanece visible en barra de tareas: {bStillVisible}");
            Console.WriteLine($"      - Iconos en barra de tareas para PID {pocBrowserPid} DESPUES de ocultar: {taskbarAfterHide} (reduccion efectiva: {taskbarBefore} -> {taskbarAfterHide})");

            // PRUEBA 5 y 6: Restaurar Perfil A y verificar conservacion de HWND y proceso
            var restoreResult = controller.RestoreAndActivateWindow(winA.Hwnd, hideResult.SavedPlacement);
            await Task.Delay(250);
            bool aRestored = controller.IsWindowVisible(winA.Hwnd) && controller.IsWindowShownInTaskbar(winA.Hwnd);
            bool hwndStillValid = controller.IsValidBrowserWindow(winA.Hwnd) && controller.IsValidBrowserWindow(winB.Hwnd);
            int taskbarAfterRestore = controller.EnumerateBrowserWindows(pocBrowserPid, includeHidden: false)
                .Count(w => w.IsTaskbarVisible);

            Console.WriteLine($"  [5-6] Restauracion y conservacion de sesion/ventanas:");
            Console.WriteLine($"      - RestoreAndActivateWindow(A): {restoreResult.Success} ({restoreResult.Code})");
            Console.WriteLine($"      - Ventana A visible de nuevo en barra de tareas: {aRestored}");
            Console.WriteLine($"      - Ambos HWNDs y proceso Chrome intactos sin cierres: {hwndStillValid}");
            Console.WriteLine($"      - Iconos en barra de tareas restaurados: {taskbarAfterRestore}");

            // PRUEBA 7: Recuperacion externa ante fallo simulado del componente nativo
            Console.WriteLine($"  [7] Recuperacion ante fallo simulado del componente nativo:");
            var hideForCrash = controller.HideWindow(winA.Hwnd);
            await Task.Delay(200);
            bool hiddenBeforeCrash = !controller.IsWindowVisible(winA.Hwnd);

            var snapshot = new RecoverySnapshot(
                DateTimeOffset.UtcNow,
                hideForCrash.SavedPlacement is not null ? [hideForCrash.SavedPlacement] : []);
            await File.WriteAllTextAsync(snapshotPath, JsonSerializer.Serialize(snapshot));

            // Ejecutar un proceso externo independiente con --recover (simulando caida del host principal)
            string currentExe = Environment.ProcessPath ?? Process.GetCurrentProcess().MainModule?.FileName ?? "";
            var recoverProc = Process.Start(new ProcessStartInfo
            {
                FileName = currentExe,
                Arguments = $"--recover \"{snapshotPath}\"",
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            });

            string recoverStdOut = "";
            int recoverExit = -1;
            if (recoverProc is not null)
            {
                recoverStdOut = await recoverProc.StandardOutput.ReadToEndAsync();
                await recoverProc.WaitForExitAsync();
                recoverExit = recoverProc.ExitCode;
            }

            await Task.Delay(250);
            bool recoveredVisible = controller.IsWindowVisible(winA.Hwnd) && controller.IsWindowShownInTaskbar(winA.Hwnd);
            Console.WriteLine($"      - Ventana A oculta antes del fallo simulado: {hiddenBeforeCrash}");
            Console.WriteLine($"      - Proceso externo --recover exitCode={recoverExit}: {recoverStdOut.Trim().Replace(Environment.NewLine, " | ")}");
            Console.WriteLine($"      - Ventana A recuperada y visible en barra de tareas: {recoveredVisible}");

            bool allChromeChecks = distinctHwnds
                && hideResult.Success
                && aHidden
                && bStillVisible
                && taskbarBefore >= 2
                && taskbarAfterHide == taskbarBefore - 1
                && restoreResult.Success
                && aRestored
                && hwndStillValid
                && taskbarAfterRestore == taskbarBefore
                && hiddenBeforeCrash
                && recoverExit == 0
                && recoveredVisible;

            Console.WriteLine($"  -> Estado PRUEBAS 2-7: {(allChromeChecks ? "PASS" : "FAIL")}");
            return allChromeChecks;
        }
        finally
        {
            // Limpieza estricta: cerrar solo el PID temporal de la PoC (nunca tocar Chrome del usuario)
            if (pocBrowserPid.HasValue)
            {
                try
                {
                    using var browserProc = Process.GetProcessById((int)pocBrowserPid.Value);
                    browserProc.Kill(entireProcessTree: true);
                    browserProc.WaitForExit(3000);
                }
                catch
                {
                    // El proceso ya pudo haber finalizado
                }
            }

            foreach (var p in launchedProcesses)
            {
                try
                {
                    if (!p.HasExited)
                    {
                        p.Kill(entireProcessTree: true);
                    }
                    p.Dispose();
                }
                catch
                {
                    // Ignorar
                }
            }

            await Task.Delay(400);
            try
            {
                if (Directory.Exists(tempRoot))
                {
                    Directory.Delete(tempRoot, recursive: true);
                }
            }
            catch
            {
                // Ignorar bloqueo transitorio en %TEMP%
            }
        }
    }

    private static Process StartChromeProfile(
        string chromePath,
        string userDataDir,
        string profileDir,
        int x,
        int y,
        int width,
        int height,
        string url)
    {
        var psi = new ProcessStartInfo
        {
            FileName = chromePath,
            Arguments = $"--user-data-dir=\"{userDataDir}\" --profile-directory=\"{profileDir}\" --no-first-run --no-default-browser-check --new-window --window-position={x},{y} --window-size={width},{height} \"{url}\"",
            UseShellExecute = false
        };
        return Process.Start(psi) ?? throw new InvalidOperationException("No se pudo iniciar Google Chrome para la PoC.");
    }

    private static async Task<NativeWindowInfo?> WaitForNewWindowAsync(
        Win32WindowController controller,
        HashSet<long> knownHwnds,
        uint? preferredPid,
        TimeSpan timeout)
    {
        var sw = Stopwatch.StartNew();
        while (sw.Elapsed < timeout)
        {
            var windows = controller.EnumerateBrowserWindows(preferredPid, includeHidden: false);
            var candidate = windows.FirstOrDefault(w => !knownHwnds.Contains(w.Hwnd) && w.IsTaskbarVisible);
            if (candidate is not null)
            {
                await Task.Delay(500);
                var refreshed = controller.EnumerateBrowserWindows(candidate.ProcessId, includeHidden: false)
                    .FirstOrDefault(w => w.Hwnd == candidate.Hwnd);
                return refreshed ?? candidate;
            }

            await Task.Delay(250);
        }

        return null;
    }

    private static string? FindChromeExecutable()
    {
        string[] candidates =
        [
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Google", "Chrome", "Application", "chrome.exe")
        ];

        return candidates.FirstOrDefault(File.Exists);
    }
}
