using System.Diagnostics;
using System.Runtime.InteropServices;
using Nexo.ProfileHost.Win32;

namespace Nexo.ChromeLauncher;

/// <summary>
/// Lanzador ligero de Windows para el acceso directo "Nexo Chrome".
/// Abre directamente el perfil indicado de Google Chrome y, cuando aparece la
/// ventana nueva de Chrome en primer plano, envía Alt+B exclusivamente a esa
/// ventana para abrir automáticamente la barra lateral Nexo.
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
        int delayMs = 1400;
        var extraUrls = new List<string>();

        for (int i = 0; i < args.Length; i++)
        {
            string arg = args[i];
            if ((arg.Equals("--profile", StringComparison.OrdinalIgnoreCase) ||
                 arg.Equals("-p", StringComparison.OrdinalIgnoreCase)) &&
                i + 1 < args.Length)
            {
                profileDirectory = args[++i].Trim();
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

        string? chromePath = FindChromeExecutable();
        if (chromePath is null)
        {
            return 1;
        }

        var controller = new Win32WindowController();
        var existingChromeHwnds = controller
            .EnumerateBrowserWindows(includeHidden: true)
            .Select(w => w.Hwnd)
            .ToHashSet();

        string arguments = $"--profile-directory=\"{profileDirectory}\"";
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

        // Esperar hasta 8 segundos a que aparezca una ventana NUEVA de Chrome para este perfil.
        // Si no aparece una ventana nueva (el perfil ya estaba abierto), no enviamos Alt+B para no cerrar
        // una barra lateral Nexo que ya estuviera abierta.
        long newHwnd = WaitForNewChromeWindow(controller, existingChromeHwnds, TimeSpan.FromSeconds(8));
        if (newHwnd == 0)
        {
            return 0;
        }

        // Esperar a que Chrome cargue la extensión Nexo y restaure las pestañas iniciales
        Thread.Sleep(delayMs);

        if (!controller.IsValidBrowserWindow(newHwnd) || !controller.IsWindowVisible(newHwnd))
        {
            return 0;
        }

        // Asegurar que la ventana nueva de Chrome tenga el foco ANTES de enviar Alt+B
        if (controller.GetForegroundWindowHandle() != newHwnd)
        {
            controller.RestoreAndActivateWindow(newHwnd);
            Thread.Sleep(200);
        }

        // Medida de seguridad: jamás enviar Alt+B si el usuario cambió a otra aplicación (Word, VS Code, etc.)
        if (controller.GetForegroundWindowHandle() != newHwnd)
        {
            return 0;
        }

        SendAltB();
        return 0;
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
