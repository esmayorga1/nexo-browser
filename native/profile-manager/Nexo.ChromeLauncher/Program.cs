using System.Diagnostics;
using System.Runtime.InteropServices;
using Nexo.ProfileHost.Win32;

namespace Nexo.ChromeLauncher;

/// <summary>
/// Lanzador ligero de Windows para el acceso directo "Nexo Chrome".
/// - Si el perfil ya tiene una ventana de Chrome abierta y no se solicitó --new-window,
///   restaura y trae al frente la ventana existente sin abrir ventanas ni pestañas duplicadas.
/// - Si el perfil no está abierto (o se usa clic derecho -> "Nuevo Nexo" / --new-window),
///   abre Chrome en ese perfil, guarda la referencia de la ventana y envía Alt+B de forma
///   segura a esa ventana nueva para abrir automáticamente la barra lateral Nexo.
/// </summary>
internal static class Program
{
    private const uint InputKeyboard = 1;
    private const uint KeyEventFKeyUp = 0x0002;
    private const ushort VkMenu = 0x12; // Alt
    private const ushort VkB = 0x42;    // B

    [StructLayout(LayoutKind.Sequential)]
    private struct Input
    {
        public uint Type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)]
        public MouseInput Mi;
        [FieldOffset(0)]
        public KeyboardInput Ki;
        [FieldOffset(0)]
        public HardwareInput Hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput
    {
        public int Dx;
        public int Dy;
        public uint MouseData;
        public uint DwFlags;
        public uint Time;
        public IntPtr DwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KeyboardInput
    {
        public ushort WVk;
        public ushort WScan;
        public uint DwFlags;
        public uint Time;
        public IntPtr DwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct HardwareInput
    {
        public uint UMsg;
        public ushort WParamL;
        public ushort WParamH;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, Input[] pInputs, int cbSize);

    [STAThread]
    public static int Main(string[] args)
    {
        string profileDirectory = "Default";
        string shortcutName = "Nexo Chrome";
        string? iconPath = null;
        int delayMs = 1400;
        bool forceNewWindow = false;
        bool setupShortcutMode = false;
        bool registerJumpListOnly = false;
        var extraUrls = new List<string>();

        for (int i = 0; i < args.Length; i++)
        {
            string arg = args[i];
            if ((arg.Equals("--profile", StringComparison.OrdinalIgnoreCase) ||
                 arg.Equals("-p", StringComparison.OrdinalIgnoreCase)) &&
                i + 1 < args.Length)
            {
                profileDirectory = SanitizeProfileName(args[++i]);
            }
            else if (arg.Equals("--new-window", StringComparison.OrdinalIgnoreCase) ||
                     arg.Equals("-n", StringComparison.OrdinalIgnoreCase))
            {
                forceNewWindow = true;
            }
            else if (arg.Equals("--setup-shortcut", StringComparison.OrdinalIgnoreCase))
            {
                setupShortcutMode = true;
            }
            else if (arg.Equals("--register-jumplist", StringComparison.OrdinalIgnoreCase))
            {
                registerJumpListOnly = true;
            }
            else if (arg.Equals("--name", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
            {
                shortcutName = args[++i].Trim();
            }
            else if (arg.Equals("--icon", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
            {
                iconPath = args[++i].Trim();
            }
            else if (arg.Equals("--delay-ms", StringComparison.OrdinalIgnoreCase) &&
                     i + 1 < args.Length &&
                     int.TryParse(args[++i], out int parsedDelay) &&
                     parsedDelay is >= 200 and <= 10000)
            {
                delayMs = parsedDelay;
            }
            else if (arg.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                     arg.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                extraUrls.Add(arg);
            }
        }

        ShellShortcutAndJumpList.ApplyCurrentProcessAppUserModelId(profileDirectory);

        string exePath = Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "Nexo.ChromeLauncher.exe");
        string effectiveIcon = ResolveIconPath(iconPath, exePath);

        if (setupShortcutMode)
        {
            return RunSetupShortcut(profileDirectory, shortcutName, exePath, effectiveIcon);
        }

        if (registerJumpListOnly)
        {
            bool ok = ShellShortcutAndJumpList.RegisterJumpList(profileDirectory, exePath, effectiveIcon);
            return ok ? 0 : 3;
        }

        // Mantener actualizada la Jump List ("Nuevo Nexo") de forma silenciosa
        ShellShortcutAndJumpList.RegisterJumpList(profileDirectory, exePath, effectiveIcon);

        var controller = new Win32WindowController();
        var allBrowserWindows = controller.EnumerateBrowserWindows(includeHidden: true);
        var validChromeHwnds = allBrowserWindows
            .Where(w => w.ProcessName.Equals("chrome.exe", StringComparison.OrdinalIgnoreCase))
            .Select(w => w.Hwnd)
            .ToHashSet();

        var state = LauncherStateStore.Load();

        // 1. Si no se pidió nueva ventana ni URLs externas, enfocar la ventana existente de este perfil
        if (!forceNewWindow && extraUrls.Count == 0)
        {
            long existingProfileHwnd = ProfileWindowMatcher.FindExistingWindowForProfile(
                profileDirectory,
                allBrowserWindows,
                state,
                WindowAumidReader.TryGetWindowAppUserModelId);

            if (existingProfileHwnd != 0 && controller.IsValidBrowserWindow(existingProfileHwnd))
            {
                string expectedAppId = ShellShortcutAndJumpList.GetShortcutAppUserModelId(profileDirectory);
                string? observedAumid = WindowAumidReader.TryGetWindowAppUserModelId(existingProfileHwnd);
                if (!string.Equals(observedAumid, expectedAppId, StringComparison.OrdinalIgnoreCase))
                {
                    if (ShellShortcutAndJumpList.ApplyWindowTaskbarIdentity(
                        existingProfileHwnd, profileDirectory, exePath, effectiveIcon, shortcutName))
                    {
                        observedAumid = expectedAppId;
                    }
                }

                LauncherStateStore.RecordWindow(state, profileDirectory, existingProfileHwnd, observedAumid, validChromeHwnds);
                LauncherStateStore.Save(state);

                controller.RestoreAndActivateWindow(existingProfileHwnd);
                return 0;
            }
        }

        // 2. No había ventana abierta del perfil, se solicitó "Nuevo Nexo" (--new-window) o se pasó una URL
        string? chromePath = FindChromeExecutable();
        if (chromePath is null)
        {
            return 1;
        }

        string arguments = $"--profile-directory=\"{profileDirectory}\"";
        if (forceNewWindow)
        {
            arguments += " --new-window";
        }
        foreach (string url in extraUrls)
        {
            arguments += $" \"{url}\"";
        }

        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = chromePath,
                Arguments = arguments,
                UseShellExecute = false,
                WorkingDirectory = Path.GetDirectoryName(chromePath) ?? string.Empty
            });
        }
        catch
        {
            return 2;
        }

        // Esperar hasta 8 segundos a que aparezca la ventana NUEVA de Chrome para este perfil
        long newHwnd = WaitForNewChromeWindow(controller, validChromeHwnds, TimeSpan.FromSeconds(8));
        if (newHwnd == 0)
        {
            return 0;
        }

        // Unificar inmediatamente la ventana nueva de Chrome bajo el único icono de Nexo en la barra de tareas
        string targetAppId = ShellShortcutAndJumpList.GetShortcutAppUserModelId(profileDirectory);
        bool branded = ShellShortcutAndJumpList.ApplyWindowTaskbarIdentity(
            newHwnd, profileDirectory, exePath, effectiveIcon, shortcutName);

        string? newWindowAumid = branded ? targetAppId : WindowAumidReader.TryGetWindowAppUserModelId(newHwnd);
        validChromeHwnds.Add(newHwnd);
        LauncherStateStore.RecordWindow(state, profileDirectory, newHwnd, newWindowAumid, validChromeHwnds);
        LauncherStateStore.Save(state);

        // Esperar a que Chrome cargue la extensión Nexo y restaure las pestañas iniciales
        Thread.Sleep(delayMs);

        if (!controller.IsValidBrowserWindow(newHwnd) || !controller.IsWindowVisible(newHwnd))
        {
            return 0;
        }

        // Reconfirmar la identidad de Nexo en caso de que Chrome haya reescrito el AppUserModelID durante su arranque
        string? postBootAumid = WindowAumidReader.TryGetWindowAppUserModelId(newHwnd);
        if (!string.Equals(postBootAumid, targetAppId, StringComparison.OrdinalIgnoreCase))
        {
            ShellShortcutAndJumpList.ApplyWindowTaskbarIdentity(
                newHwnd, profileDirectory, exePath, effectiveIcon, shortcutName);
        }

        // Asegurar que la ventana nueva de Chrome tenga el foco ANTES de enviar Alt+B
        if (controller.GetForegroundWindowHandle() != newHwnd)
        {
            controller.RestoreAndActivateWindow(newHwnd);
            Thread.Sleep(200);
        }

        // Medida de seguridad: jamás enviar Alt+B si el usuario cambió a otra aplicación
        if (controller.GetForegroundWindowHandle() != newHwnd)
        {
            return 0;
        }

        SendAltB();
        return 0;
    }

    private static int RunSetupShortcut(
        string profileDirectory,
        string shortcutName,
        string exePath,
        string iconPath)
    {
        try
        {
            string appId = ShellShortcutAndJumpList.GetShortcutAppUserModelId(profileDirectory);
            string workingDir = Path.GetDirectoryName(exePath) ?? string.Empty;
            string arguments = $"--profile \"{profileDirectory}\"";
            string description = $"Abrir Nexo Chrome ({profileDirectory}). Si ya está abierto, enfoca la ventana activa.";

            string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            string startMenuDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "Microsoft", "Windows", "Start Menu", "Programs");

            string[] targets =
            [
                Path.Combine(desktopDir, $"{shortcutName}.lnk"),
                Path.Combine(startMenuDir, $"{shortcutName}.lnk")
            ];

            foreach (string lnkPath in targets)
            {
                ShellShortcutAndJumpList.CreateShortcutWithAppId(
                    shortcutPath: lnkPath,
                    targetPath: exePath,
                    arguments: arguments,
                    workingDirectory: workingDir,
                    iconPath: iconPath,
                    description: description,
                    appUserModelId: appId);
            }

            ShellShortcutAndJumpList.RegisterJumpList(profileDirectory, exePath, iconPath);
            return 0;
        }
        catch
        {
            return 4;
        }
    }

    private static string SanitizeProfileName(string raw)
    {
        string cleaned = raw.Replace("\"", string.Empty).Trim();
        return string.IsNullOrWhiteSpace(cleaned) ? "Default" : cleaned;
    }

    private static string ResolveIconPath(string? explicitIconPath, string exePath)
    {
        if (!string.IsNullOrWhiteSpace(explicitIconPath) && File.Exists(explicitIconPath))
        {
            return explicitIconPath;
        }

        string installedIcon = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "NexoProfileManager",
            "nexo.ico");

        return File.Exists(installedIcon) ? installedIcon : exePath;
    }

    private static long WaitForNewChromeWindow(
        Win32WindowController controller,
        HashSet<long> existingHwnds,
        TimeSpan timeout)
    {
        var sw = Stopwatch.StartNew();
        while (sw.Elapsed < timeout)
        {
            var current = controller.EnumerateBrowserWindows(includeHidden: false);
            var newlyOpened = current.FirstOrDefault(w =>
                !existingHwnds.Contains(w.Hwnd) &&
                w.IsTaskbarVisible &&
                w.ProcessName.Equals("chrome.exe", StringComparison.OrdinalIgnoreCase));

            if (newlyOpened is not null)
            {
                return newlyOpened.Hwnd;
            }

            Thread.Sleep(150);
        }

        return 0;
    }

    private static void SendAltB()
    {
        var inputs = new Input[]
        {
            new()
            {
                Type = InputKeyboard,
                U = new InputUnion { Ki = new KeyboardInput { WVk = VkMenu, DwFlags = 0 } }
            },
            new()
            {
                Type = InputKeyboard,
                U = new InputUnion { Ki = new KeyboardInput { WVk = VkB, DwFlags = 0 } }
            },
            new()
            {
                Type = InputKeyboard,
                U = new InputUnion { Ki = new KeyboardInput { WVk = VkB, DwFlags = KeyEventFKeyUp } }
            },
            new()
            {
                Type = InputKeyboard,
                U = new InputUnion { Ki = new KeyboardInput { WVk = VkMenu, DwFlags = KeyEventFKeyUp } }
            }
        };

        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<Input>());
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
