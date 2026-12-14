using System.Text;
using System.Text.Json;
using Nexo.ChromeLauncher;
using Nexo.ProfileHost.Core;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Tests;

internal sealed class FakeAutostartManager : IAutostartManager
{
    public bool Enabled { get; private set; }
    public bool IsEnabled() => Enabled;
    public bool SetEnabled(bool enabled)
    {
        Enabled = enabled;
        return true;
    }
}

internal sealed class FakeWindowController : IWindowController
{
    public sealed class FakeWindow
    {
        public long Hwnd { get; init; }
        public uint ProcessId { get; init; } = 4200;
        public bool Exists { get; set; } = true;
        public bool IsVisible { get; set; } = true;
        public bool IsMaximized { get; set; }
        public bool IsMinimized { get; set; }
        public int Left { get; set; }
        public int Top { get; set; }
        public int Width { get; set; } = 1280;
        public int Height { get; set; } = 800;
        public uint Dpi { get; set; } = 96;
        public long MonitorHandle { get; set; } = 0x1001;
        public bool FailRestore { get; set; }
    }

    public Dictionary<long, FakeWindow> Windows { get; } = new();
    public long ForegroundHwnd { get; set; }

    public IReadOnlyList<NativeWindowInfo> EnumerateBrowserWindows(uint? filterProcessId = null, bool includeHidden = true)
    {
        return Windows.Values
            .Where(w => w.Exists && (includeHidden || w.IsVisible) && (!filterProcessId.HasValue || w.ProcessId == filterProcessId.Value))
            .Select(w => new NativeWindowInfo(
                w.Hwnd,
                w.ProcessId,
                "chrome.exe",
                "Chrome_WidgetWin_1",
                w.IsVisible,
                w.IsVisible,
                w.IsMinimized,
                w.IsMaximized,
                w.Hwnd == ForegroundHwnd,
                w.Left,
                w.Top,
                w.Width,
                w.Height,
                w.Dpi,
                w.MonitorHandle))
            .ToList();
    }

    public bool IsValidBrowserWindow(long hwndValue) =>
        Windows.TryGetValue(hwndValue, out var w) && w.Exists;

    public bool IsWindowVisible(long hwndValue) =>
        Windows.TryGetValue(hwndValue, out var w) && w.Exists && w.IsVisible;

    public bool IsWindowShownInTaskbar(long hwndValue) => IsWindowVisible(hwndValue);

    public long GetForegroundWindowHandle() => ForegroundHwnd;

    public WindowOperationResult HideWindow(long hwndValue)
    {
        if (!Windows.TryGetValue(hwndValue, out var w) || !w.Exists)
        {
            return new WindowOperationResult(false, "INVALID_HWND", "No existe.");
        }

        var saved = new SavedWindowPlacement(
            w.Hwnd,
            w.ProcessId,
            w.IsMaximized ? 3 : 1,
            w.IsMaximized,
            w.IsMinimized,
            w.Left,
            w.Top,
            w.Left + w.Width,
            w.Top + w.Height,
            w.MonitorHandle,
            DateTimeOffset.UtcNow);
        w.IsVisible = false;
        return new WindowOperationResult(true, "HIDDEN", "Oculta.", saved);
    }

    public WindowOperationResult RestoreAndActivateWindow(long hwndValue, SavedWindowPlacement? savedPlacement = null)
    {
        if (!Windows.TryGetValue(hwndValue, out var w) || !w.Exists)
        {
            return new WindowOperationResult(false, "INVALID_HWND", "No existe.");
        }

        if (w.FailRestore)
        {
            return new WindowOperationResult(false, "RESTORE_FAILED", "Fallo simulado de restauración.");
        }

        w.IsVisible = true;
        if (savedPlacement?.WasMaximized == true)
        {
            w.IsMaximized = true;
        }

        ForegroundHwnd = w.Hwnd;
        return new WindowOperationResult(true, "RESTORED_AND_FOCUSED", "Restaurada.");
    }

    public WindowOperationResult RestoreVisibilityOnly(long hwndValue, SavedWindowPlacement? savedPlacement = null)
    {
        if (!Windows.TryGetValue(hwndValue, out var w) || !w.Exists || w.FailRestore)
        {
            return new WindowOperationResult(false, "RESTORE_FAILED", "No restaurada.");
        }

        w.IsVisible = true;
        if (savedPlacement?.WasMaximized == true)
        {
            w.IsMaximized = true;
        }

        return new WindowOperationResult(true, "RESTORED", "Restaurada.");
    }
}

internal static class Program
{
    private const string AuthExtId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    private static int _passed;
    private static int _failed;

    public static int Main()
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.WriteLine("=== SUITE AUTOMATIZADA — NEXO PROFILE MANAGER HOST (.NET 8) ===");

        Run("1. Validación estricta de protocolo y lista blanca de extensiones", TestProtocolValidation);
        Run("2. Correlación sin títulos con geometría idéntica en el mismo PID", TestNonTitleCorrelationIdenticalRects);
        Run("3. Cambio manual con 2, 4 y 8 perfiles + protección de ventana no registrada", TestMultiProfileSwitching2_4_8);
        Run("4. Ausencia de cambios automáticos por eventos en segundo plano (sync_state)", TestNoAutomaticSwitchOnBackgroundEvents);
        Run("5. Garantía anti-pantalla-vacía si falla la restauración del destino", TestSafetyGuardWhenTargetRestoreFails);
        Run("6. Conservación de estado maximizado y múltiples monitores", TestMaximizedAndMultiMonitorPreservation);
        Run("7. Modos Tradicional, Recuperación, Mostrar todas temporalmente y Desactivar gestor", TestWindowModesAndDisable);
        Run("8. Recuperación automática ante desconexión de perfil activo y caída persistida", TestDisconnectAndCrashRecovery);
        Run("9. Reordenamiento, edición de metadatos, inicio automático y baja de perfil", TestMetadataOrderAutostartAndUnregister);
        Run("10. Registro técnico sanitizado libre de información sensible", TestSanitizedLogger);
        Run("11. Reutilización de ventana activa por perfil en Nexo.ChromeLauncher", TestChromeLauncherProfileWindowMatching);

        Console.WriteLine();
        Console.WriteLine($"RESUMEN: {_passed} aprobadas, {_failed} fallidas.");
        return _failed == 0 ? 0 : 1;
    }

    private static void Run(string name, Action test)
    {
        try
        {
            test();
            _passed++;
            Console.WriteLine($"  [PASS] {name}");
        }
        catch (Exception ex)
        {
            _failed++;
            Console.WriteLine($"  [FAIL] {name}: {ex.Message}");
        }
    }

    private static void Assert(bool condition, string message)
    {
        if (!condition)
        {
            throw new InvalidOperationException(message);
        }
    }

    private static (ProfileCoordinatorEngine Engine, FakeWindowController Win, LocalStateStore Store, FakeAutostartManager Auto, string TempDir) CreateHarness()
    {
        string tempDir = Path.Combine(Path.GetTempPath(), $"nexo-host-test-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDir);
        File.WriteAllText(
            Path.Combine(tempDir, "authorized-extensions.json"),
            JsonSerializer.Serialize(new[] { AuthExtId }));

        var store = new LocalStateStore(tempDir);
        var logger = new SanitizedLogger(tempDir);
        var win = new FakeWindowController();
        var auto = new FakeAutostartManager();
        var engine = new ProfileCoordinatorEngine(win, store, auto, logger, requireAllowlist: true);
        return (engine, win, store, auto, tempDir);
    }

    private static void Cleanup(string dir)
    {
        try
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
        catch
        {
            // Ignorar
        }
    }

    private static void TestProtocolValidation()
    {
        var allowlist = new HashSet<string> { AuthExtId };

        var badCmd = ProtocolValidator.ValidateCommand(new IncomingCommand
        {
            Type = "drop_table",
            InstallationId = "inst_12345678",
            ExtensionId = AuthExtId
        }, allowlist);
        Assert(!badCmd.IsValid && badCmd.Code == "UNKNOWN_COMMAND", "Debe rechazar comandos desconocidos.");

        var badExt = ProtocolValidator.ValidateCommand(new IncomingCommand
        {
            Type = "hello",
            InstallationId = "inst_12345678",
            ExtensionId = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        }, allowlist);
        Assert(!badExt.IsValid && badExt.Code == "UNAUTHORIZED_EXTENSION", "Debe rechazar extensiones no autorizadas.");

        var badInstall = ProtocolValidator.ValidateCommand(new IncomingCommand
        {
            Type = "hello",
            InstallationId = "bad;id",
            ExtensionId = AuthExtId
        }, allowlist);
        Assert(!badInstall.IsValid && badInstall.Code == "INVALID_INSTALLATION_ID", "Debe rechazar installationId inválido.");

        var badColor = ProtocolValidator.ValidateCommand(new IncomingCommand
        {
            Type = "register_profile",
            InstallationId = "inst_12345678",
            ExtensionId = AuthExtId,
            Color = "javascript:alert(1)"
        }, allowlist);
        Assert(!badColor.IsValid && badColor.Code == "INVALID_COLOR", "Debe rechazar colores no hexadecimales.");
    }

    private static void TestNonTitleCorrelationIdenticalRects()
    {
        var win = new FakeWindowController();
        // Dos ventanas en el MISMO PID con EXACTAMENTE las mismas coordenadas y tamaño (p. ej. maximizadas)
        win.Windows[0x1001] = new FakeWindowController.FakeWindow { Hwnd = 0x1001, ProcessId = 5000, IsMaximized = true, Left = 0, Top = 0, Width = 1920, Height = 1080 };
        win.Windows[0x1002] = new FakeWindowController.FakeWindow { Hwnd = 0x1002, ProcessId = 5000, IsMaximized = true, Left = 0, Top = 0, Width = 1920, Height = 1080 };

        var correlator = new WindowCorrelator(win);

        // Perfil A enfoca ventana 0x1001 -> vínculo inequívoco por ForegroundWindow
        win.ForegroundHwnd = 0x1001;
        var bindA = correlator.CorrelateProfileWindows(
            5000,
            [new ChromeWindowDescriptor { WindowId = 10, Focused = true, State = "maximized", Left = 0, Top = 0, Width = 1920, Height = 1080 }],
            new Dictionary<int, long>(),
            new HashSet<long>());
        Assert(bindA.Count == 1 && bindA[10] == 0x1001, "Perfil A debió enlazarse a 0x1001 por foco verificado.");

        // Perfil B reporta ventana en el mismo PID -> al excluir 0x1001 solo queda 0x1002 libre
        var bindB = correlator.CorrelateProfileWindows(
            5000,
            [new ChromeWindowDescriptor { WindowId = 20, Focused = false, State = "maximized", Left = 0, Top = 0, Width = 1920, Height = 1080 }],
            new Dictionary<int, long>(),
            new HashSet<long> { 0x1001 });
        Assert(bindB.Count == 1 && bindB[20] == 0x1002, "Perfil B debió enlazarse a 0x1002 por exclusión sin títulos.");
    }

    private static void TestMultiProfileSwitching2_4_8()
    {
        foreach (int profileCount in new[] { 2, 4, 8 })
        {
            var (engine, win, _, _, tempDir) = CreateHarness();
            try
            {
                // Ventana externa NO registrada en el gestor (jamás debe ocultarse)
                const long unregisteredHwnd = 0x9999;
                win.Windows[unregisteredHwnd] = new FakeWindowController.FakeWindow { Hwnd = unregisteredHwnd, ProcessId = 4200, Left = 900, Top = 100 };

                for (int i = 0; i < profileCount; i++)
                {
                    long hwnd = 0x2000 + i;
                    win.Windows[hwnd] = new FakeWindowController.FakeWindow { Hwnd = hwnd, ProcessId = 4200, Left = 100 + i * 40, Top = 100 };
                    win.ForegroundHwnd = hwnd;

                    var reg = engine.ProcessCommand(new IncomingCommand
                    {
                        Type = "register_profile",
                        InstallationId = $"profile_inst_{i:D2}",
                        ExtensionId = AuthExtId,
                        BrowserPid = 4200,
                        Name = $"Perfil {i + 1}",
                        Color = "#2563eb",
                        Avatar = "briefcase",
                        TabCount = i + 3,
                        ActiveTabId = 100 + i,
                        Windows =
                        [
                            new ChromeWindowDescriptor
                            {
                                WindowId = 100 + i,
                                Focused = true,
                                State = "normal",
                                Left = 100 + i * 40,
                                Top = 100,
                                Width = 1280,
                                Height = 800,
                                TabCount = i + 3,
                                ActiveTabId = 100 + i
                            }
                        ]
                    });
                    Assert(reg.Ok, $"Registro falló para perfil {i} (grupo {profileCount}).");
                }

                // Cambiar manualmente al Perfil 0
                var sw = engine.ProcessCommand(new IncomingCommand
                {
                    Type = "switch_profile",
                    InstallationId = $"profile_inst_{profileCount - 1:D2}",
                    TargetInstallationId = "profile_inst_00",
                    ExtensionId = AuthExtId
                });
                Assert(sw.Ok, $"Cambio manual falló en escenario de {profileCount} perfiles.");
                Assert(win.IsWindowVisible(0x2000), "Perfil destino 0 debe quedar visible.");
                for (int i = 1; i < profileCount; i++)
                {
                    Assert(!win.IsWindowVisible(0x2000 + i), $"Perfil {i} debió ocultarse en modo unificado.");
                }

                Assert(win.IsWindowVisible(unregisteredHwnd), "Ventana no registrada JAMÁS debe ocultarse.");

                // Cambiar manualmente al último perfil y confirmar que Perfil 0 se oculta y conserva metadatos
                var swLast = engine.ProcessCommand(new IncomingCommand
                {
                    Type = "switch_profile",
                    InstallationId = "profile_inst_00",
                    TargetInstallationId = $"profile_inst_{profileCount - 1:D2}",
                    ExtensionId = AuthExtId
                });
                Assert(swLast.Ok, "Segundo cambio manual falló.");
                Assert(!win.IsWindowVisible(0x2000), "Perfil 0 debió ocultarse al cambiar al último.");
                Assert(win.IsWindowVisible(0x2000 + profileCount - 1), "Último perfil debe quedar visible.");
                Assert(swLast.Snapshot?.Profiles.First(p => p.InstallationId == "profile_inst_00").LastActiveTabId == 100,
                    "Debe conservar la última pestaña seleccionada de cada perfil.");
            }
            finally
            {
                Cleanup(tempDir);
            }
        }
    }

    private static void TestNoAutomaticSwitchOnBackgroundEvents()
    {
        var (engine, win, _, _, tempDir) = CreateHarness();
        try
        {
            win.Windows[0x3001] = new FakeWindowController.FakeWindow { Hwnd = 0x3001, ProcessId = 4200 };
            win.Windows[0x3002] = new FakeWindowController.FakeWindow { Hwnd = 0x3002, ProcessId = 4200 };

            win.ForegroundHwnd = 0x3001;
            engine.ProcessCommand(new IncomingCommand
            {
                Type = "register_profile",
                InstallationId = "inst_work_01",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                Name = "Trabajo",
                Windows = [new ChromeWindowDescriptor { WindowId = 1, Focused = true, TabCount = 4 }]
            });

            win.ForegroundHwnd = 0x3002;
            engine.ProcessCommand(new IncomingCommand
            {
                Type = "register_profile",
                InstallationId = "inst_personal_02",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                Name = "Personal",
                Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = true, TabCount = 2 }]
            });

            engine.ProcessCommand(new IncomingCommand
            {
                Type = "switch_profile",
                InstallationId = "inst_personal_02",
                TargetInstallationId = "inst_work_01",
                ExtensionId = AuthExtId
            });

            // Simular actividad en segundo plano (nueva pestaña o notificación) en Personal
            var sync = engine.ProcessCommand(new IncomingCommand
            {
                Type = "sync_state",
                InstallationId = "inst_personal_02",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                TabCount = 5,
                ActiveTabId = 777,
                Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = false, TabCount = 5, ActiveTabId = 777 }]
            });

            Assert(sync.Ok, "sync_state debe aceptarse.");
            Assert(sync.Snapshot?.ActiveProfileId == "inst_work_01", "sync_state JAMÁS debe cambiar automáticamente el perfil activo.");
            Assert(win.IsWindowVisible(0x3001) && !win.IsWindowVisible(0x3002), "La visibilidad de ventanas no debe alterarse por actividad en segundo plano.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestSafetyGuardWhenTargetRestoreFails()
    {
        var (engine, win, _, _, tempDir) = CreateHarness();
        try
        {
            win.Windows[0x4001] = new FakeWindowController.FakeWindow { Hwnd = 0x4001, ProcessId = 4200 };
            win.Windows[0x4002] = new FakeWindowController.FakeWindow { Hwnd = 0x4002, ProcessId = 4200, FailRestore = true, IsVisible = false };

            win.ForegroundHwnd = 0x4001;
            engine.ProcessCommand(new IncomingCommand
            {
                Type = "register_profile",
                InstallationId = "inst_alpha_01",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                Name = "Alpha",
                Windows = [new ChromeWindowDescriptor { WindowId = 1, Focused = true }]
            });

            win.ForegroundHwnd = 0x4002;
            engine.ProcessCommand(new IncomingCommand
            {
                Type = "register_profile",
                InstallationId = "inst_beta_02",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                Name = "Beta",
                Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = true }]
            });

            var res = engine.ProcessCommand(new IncomingCommand
            {
                Type = "switch_profile",
                InstallationId = "inst_alpha_01",
                TargetInstallationId = "inst_beta_02",
                ExtensionId = AuthExtId
            });

            Assert(!res.Ok && res.Code == "TARGET_RESTORE_FAILED", "Debe reportar fallo al restaurar destino.");
            Assert(win.IsWindowVisible(0x4001), "Si falla el destino, la ventana origen NO debe ocultarse.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestMaximizedAndMultiMonitorPreservation()
    {
        var (engine, win, _, _, tempDir) = CreateHarness();
        try
        {
            win.Windows[0x5001] = new FakeWindowController.FakeWindow { Hwnd = 0x5001, ProcessId = 4200, IsMaximized = true, MonitorHandle = 0xAAA1 };
            win.Windows[0x5002] = new FakeWindowController.FakeWindow { Hwnd = 0x5002, ProcessId = 4200, IsMaximized = false, MonitorHandle = 0xBBB2, Left = 1920, Top = 0 };

            win.ForegroundHwnd = 0x5001;
            engine.ProcessCommand(new IncomingCommand
            {
                Type = "register_profile",
                InstallationId = "inst_mon1_01",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                Name = "Monitor 1 Max",
                Windows = [new ChromeWindowDescriptor { WindowId = 1, Focused = true, State = "maximized" }]
            });

            win.ForegroundHwnd = 0x5002;
            engine.ProcessCommand(new IncomingCommand
            {
                Type = "register_profile",
                InstallationId = "inst_mon2_02",
                ExtensionId = AuthExtId,
                BrowserPid = 4200,
                Name = "Monitor 2",
                Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = true, State = "normal", Left = 1920 }]
            });

            engine.ProcessCommand(new IncomingCommand
            {
                Type = "switch_profile",
                InstallationId = "inst_mon1_01",
                TargetInstallationId = "inst_mon2_02",
                ExtensionId = AuthExtId
            });

            // Simular que al ocultarse perdió la bandera maximizada antes de restaurar
            win.Windows[0x5001].IsMaximized = false;

            engine.ProcessCommand(new IncomingCommand
            {
                Type = "switch_profile",
                InstallationId = "inst_mon2_02",
                TargetInstallationId = "inst_mon1_01",
                ExtensionId = AuthExtId
            });

            Assert(win.Windows[0x5001].IsVisible && win.Windows[0x5001].IsMaximized, "Debe preservar el estado maximizado al restaurar.");
            Assert(win.Windows[0x5001].MonitorHandle == 0xAAA1, "Debe preservar el monitor original.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestWindowModesAndDisable()
    {
        var (engine, win, _, _, tempDir) = CreateHarness();
        try
        {
            win.Windows[0x6001] = new FakeWindowController.FakeWindow { Hwnd = 0x6001, ProcessId = 4200 };
            win.Windows[0x6002] = new FakeWindowController.FakeWindow { Hwnd = 0x6002, ProcessId = 4200 };

            win.ForegroundHwnd = 0x6001;
            engine.ProcessCommand(new IncomingCommand { Type = "register_profile", InstallationId = "inst_mode_01", ExtensionId = AuthExtId, BrowserPid = 4200, Name = "Uno", Windows = [new ChromeWindowDescriptor { WindowId = 1, Focused = true }] });
            win.ForegroundHwnd = 0x6002;
            engine.ProcessCommand(new IncomingCommand { Type = "register_profile", InstallationId = "inst_mode_02", ExtensionId = AuthExtId, BrowserPid = 4200, Name = "Dos", Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = true }] });

            engine.ProcessCommand(new IncomingCommand { Type = "switch_profile", InstallationId = "inst_mode_02", TargetInstallationId = "inst_mode_01", ExtensionId = AuthExtId });
            Assert(!win.IsWindowVisible(0x6002), "Dos debe estar oculto en modo unificado.");

            // Mostrar todas temporalmente
            var tempShow = engine.ProcessCommand(new IncomingCommand { Type = "show_all_temporarily", InstallationId = "inst_mode_01", ExtensionId = AuthExtId });
            Assert(tempShow.Ok && tempShow.Snapshot?.TemporaryShowAll == true && win.IsWindowVisible(0x6002), "Mostrar todas temporalmente debe restaurar Dos manteniendo modo unificado.");

            // Volver a ocultar cambiando manualmente
            engine.ProcessCommand(new IncomingCommand { Type = "switch_profile", InstallationId = "inst_mode_01", TargetInstallationId = "inst_mode_02", ExtensionId = AuthExtId });
            Assert(!win.IsWindowVisible(0x6001), "Uno debe ocultarse tras nuevo cambio manual.");

            // Desactivar gestor debe restaurar todas inmediatamente
            var disable = engine.ProcessCommand(new IncomingCommand { Type = "set_preferences", InstallationId = "inst_mode_02", ExtensionId = AuthExtId, Enabled = false });
            Assert(disable.Ok && win.IsWindowVisible(0x6001) && win.IsWindowVisible(0x6002), "Desactivar el gestor debe restaurar todas las ventanas.");

            // Modo tradicional
            var trad = engine.ProcessCommand(new IncomingCommand { Type = "set_mode", InstallationId = "inst_mode_02", ExtensionId = AuthExtId, Mode = WindowModes.Traditional });
            Assert(trad.Ok && trad.Snapshot?.Mode == WindowModes.Traditional, "Debe cambiar a modo tradicional.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestDisconnectAndCrashRecovery()
    {
        var (engine, win, store, auto, tempDir) = CreateHarness();
        try
        {
            win.Windows[0x7001] = new FakeWindowController.FakeWindow { Hwnd = 0x7001, ProcessId = 4200 };
            win.Windows[0x7002] = new FakeWindowController.FakeWindow { Hwnd = 0x7002, ProcessId = 4200 };

            win.ForegroundHwnd = 0x7001;
            engine.ProcessCommand(new IncomingCommand { Type = "register_profile", InstallationId = "inst_rec_01", ExtensionId = AuthExtId, BrowserPid = 4200, Name = "P1", Windows = [new ChromeWindowDescriptor { WindowId = 1, Focused = true }] });
            win.ForegroundHwnd = 0x7002;
            engine.ProcessCommand(new IncomingCommand { Type = "register_profile", InstallationId = "inst_rec_02", ExtensionId = AuthExtId, BrowserPid = 4200, Name = "P2", Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = true }] });

            engine.ProcessCommand(new IncomingCommand { Type = "switch_profile", InstallationId = "inst_rec_02", TargetInstallationId = "inst_rec_01", ExtensionId = AuthExtId });
            Assert(!win.IsWindowVisible(0x7002), "P2 debe estar oculto.");

            // Verificar que managed-windows.json persistió el HWND oculto para recuperación ante caída
            var diskSnapshot = store.LoadManagedWindows();
            Assert(diskSnapshot.HiddenWindows.Any(h => h.Hwnd == 0x7002), "managed-windows.json debe persistir 0x7002.");

            // Simular arranque de un NUEVO Coordinador tras caída inesperada del anterior
            var logger2 = new SanitizedLogger(tempDir);
            _ = new ProfileCoordinatorEngine(win, store, auto, logger2, requireAllowlist: true);
            Assert(win.IsWindowVisible(0x7002), "El nuevo Coordinador al arrancar tras caída debe restaurar 0x7002 automáticamente.");

            // Probar también recuperación automática al desconectarse el perfil activo visible
            engine.ProcessCommand(new IncomingCommand { Type = "switch_profile", InstallationId = "inst_rec_02", TargetInstallationId = "inst_rec_01", ExtensionId = AuthExtId });
            Assert(!win.IsWindowVisible(0x7002), "P2 oculto de nuevo.");
            engine.HandleClientDisconnected("inst_rec_01");
            Assert(win.IsWindowVisible(0x7002), "Al desconectarse el perfil activo visible, P2 debe restaurarse automáticamente.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestMetadataOrderAutostartAndUnregister()
    {
        var (engine, win, _, auto, tempDir) = CreateHarness();
        try
        {
            win.Windows[0x8001] = new FakeWindowController.FakeWindow { Hwnd = 0x8001, ProcessId = 4200 };
            win.Windows[0x8002] = new FakeWindowController.FakeWindow { Hwnd = 0x8002, ProcessId = 4200 };

            win.ForegroundHwnd = 0x8001;
            engine.ProcessCommand(new IncomingCommand { Type = "register_profile", InstallationId = "inst_meta_01", ExtensionId = AuthExtId, BrowserPid = 4200, Name = "A", Windows = [new ChromeWindowDescriptor { WindowId = 1, Focused = true }] });
            win.ForegroundHwnd = 0x8002;
            engine.ProcessCommand(new IncomingCommand { Type = "register_profile", InstallationId = "inst_meta_02", ExtensionId = AuthExtId, BrowserPid = 4200, Name = "B", Windows = [new ChromeWindowDescriptor { WindowId = 2, Focused = true }] });

            var upd = engine.ProcessCommand(new IncomingCommand { Type = "update_profile_meta", InstallationId = "inst_meta_01", ExtensionId = AuthExtId, Name = "Corporativo", Color = "#059669", Avatar = "shield" });
            Assert(upd.Ok && upd.Snapshot?.Profiles.First(p => p.InstallationId == "inst_meta_01").Name == "Corporativo", "Debe actualizar nombre/color/avatar.");

            var reord = engine.ProcessCommand(new IncomingCommand { Type = "reorder_profiles", InstallationId = "inst_meta_01", ExtensionId = AuthExtId, OrderedInstallationIds = ["inst_meta_02", "inst_meta_01"] });
            Assert(reord.Ok && reord.Snapshot?.Profiles[0].InstallationId == "inst_meta_02", "Debe respetar el nuevo orden de perfiles.");

            var pref = engine.ProcessCommand(new IncomingCommand { Type = "set_preferences", InstallationId = "inst_meta_01", ExtensionId = AuthExtId, WindowsAutostart = true, StartupBehavior = StartupBehaviors.ApplyUnified });
            Assert(pref.Ok && auto.Enabled && pref.Snapshot?.WindowsAutostart == true, "Debe actualizar inicio automático y comportamiento al iniciar.");

            // Ocultar B y luego desregistrar B -> debe restaurar su ventana antes de quitarlo
            engine.ProcessCommand(new IncomingCommand { Type = "switch_profile", InstallationId = "inst_meta_02", TargetInstallationId = "inst_meta_01", ExtensionId = AuthExtId });
            Assert(!win.IsWindowVisible(0x8002), "B oculto.");
            var unreg = engine.ProcessCommand(new IncomingCommand { Type = "unregister_profile", InstallationId = "inst_meta_01", TargetInstallationId = "inst_meta_02", ExtensionId = AuthExtId });
            Assert(unreg.Ok && win.IsWindowVisible(0x8002) && unreg.Snapshot?.Profiles.Count == 1, "Desregistrar perfil debe restaurar su ventana y quitarlo del registro.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestSanitizedLogger()
    {
        string tempDir = Path.Combine(Path.GetTempPath(), $"nexo-log-test-{Guid.NewGuid():N}");
        try
        {
            var logger = new SanitizedLogger(tempDir);
            logger.Info("TEST_EVENT", "inst=abcdef12\r\nFAKE_INJECTION");
            string content = File.ReadAllText(logger.LogFilePath);
            Assert(!content.Contains("\r\nFAKE_INJECTION"), "El logger debe impedir inyección de saltos de línea.");
            Assert(SanitizedLogger.RedactInstallationId("1234567890abcdef") == "12345678...", "Debe truncar identificadores.");
        }
        finally
        {
            Cleanup(tempDir);
        }
    }

    private static void TestChromeLauncherProfileWindowMatching()
    {
        var winDefault = new NativeWindowInfo(0xA001, 7000, "chrome.exe", "Chrome_WidgetWin_1", true, true, false, true, false, 0, 0, 1920, 1080, 96, 1);
        var winProfile1 = new NativeWindowInfo(0xA002, 7000, "chrome.exe", "Chrome_WidgetWin_1", true, true, false, false, true, 100, 100, 1280, 800, 96, 1);
        var winDefaultMinimized = new NativeWindowInfo(0xA003, 7000, "chrome.exe", "Chrome_WidgetWin_1", true, true, true, false, false, 0, 0, 1280, 800, 96, 1);

        var aumids = new Dictionary<long, string?>
        {
            [0xA001] = "Chrome",
            [0xA002] = "Chrome.UserData.Profile1",
            [0xA003] = "Chrome.UserData.Default"
        };

        var emptyState = new LauncherState();

        // 1. Con solo Profile 1 abierto, buscar Default NO debe enfocar Profile 1
        long onlyOtherProfile = ProfileWindowMatcher.FindExistingWindowForProfile(
            "Default",
            [winProfile1],
            emptyState,
            h => aumids.GetValueOrDefault(h));
        Assert(onlyOtherProfile == 0, "Default no debe confundirse con una ventana de Profile 1.");

        // 2. Con Default y Profile 1 abiertos, Default encuentra 0xA001 y Profile 1 encuentra 0xA002
        long foundDefault = ProfileWindowMatcher.FindExistingWindowForProfile(
            "Default",
            [winProfile1, winDefaultMinimized, winDefault],
            emptyState,
            h => aumids.GetValueOrDefault(h));
        Assert(foundDefault == 0xA001, "Debe reutilizar la ventana activa no minimizada de Default.");

        long foundProfile1 = ProfileWindowMatcher.FindExistingWindowForProfile(
            "Profile 1",
            [winDefault, winProfile1],
            emptyState,
            h => aumids.GetValueOrDefault(h));
        Assert(foundProfile1 == 0xA002, "Debe localizar exactamente la ventana de Profile 1 por AppUserModelID.");

        // 3. Si una ventana de Default está minimizada y es la única del perfil, igual debe encontrarla para restaurarla
        long foundMin = ProfileWindowMatcher.FindExistingWindowForProfile(
            "Default",
            [winProfile1, winDefaultMinimized],
            emptyState,
            h => aumids.GetValueOrDefault(h));
        Assert(foundMin == 0xA003, "Debe localizar la ventana minimizada de Default para restaurarla.");

        // 4. Persistencia de HWND rastreado: si la ventana registrada sigue viva, prioriza ese HWND aunque esté oculto
        var hiddenDefault = new NativeWindowInfo(0xA004, 7000, "chrome.exe", "Chrome_WidgetWin_1", false, false, false, false, false, 0, 0, 1280, 800, 96, 1);
        var state = new LauncherState();
        LauncherStateStore.RecordWindow(state, "Default", 0xA004, "Nexo.ChromeLauncher.Default", [0xA004]);
        long foundTracked = ProfileWindowMatcher.FindExistingWindowForProfile(
            "Default",
            [winProfile1, hiddenDefault],
            state,
            h => h == 0xA004 ? "Nexo.ChromeLauncher.Default" : aumids.GetValueOrDefault(h));
        Assert(foundTracked == 0xA004, "Debe encontrar y restaurar la ventana registrada de Default incluso si estaba oculta.");

        // 5. Ventana ya unificada con AppUserModelID de Nexo debe seguir coincidiendo únicamente con su perfil
        Assert(ProfileWindowMatcher.DoesAumidMatchProfile("Nexo.ChromeLauncher.Default", "Default"),
            "Nexo.ChromeLauncher.Default debe coincidir con Default.");
        Assert(!ProfileWindowMatcher.DoesAumidMatchProfile("Nexo.ChromeLauncher.Default", "Profile 1"),
            "Nexo.ChromeLauncher.Default no debe coincidir con Profile 1.");
        Assert(ProfileWindowMatcher.DoesAumidMatchProfile("Nexo.ChromeLauncher.Profile1", "Profile 1"),
            "Nexo.ChromeLauncher.Profile1 debe coincidir con Profile 1.");
        Assert(!ProfileWindowMatcher.DoesAumidMatchProfile("Nexo.ChromeLauncher.Profile1", "Default"),
            "Nexo.ChromeLauncher.Profile1 no debe coincidir con Default.");
    }
}
