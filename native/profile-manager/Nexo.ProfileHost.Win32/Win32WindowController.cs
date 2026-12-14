using System.Runtime.InteropServices;
using System.Text;

namespace Nexo.ProfileHost.Win32;

/// <summary>
/// Controlador Win32 seguro para enumerar, correlacionar sin títulos,
/// ocultar, restaurar y activar ventanas de navegadores Chromium en Windows.
/// </summary>
public sealed class Win32WindowController
{
    private static readonly HashSet<string> SupportedBrowserProcesses = new(StringComparer.OrdinalIgnoreCase)
    {
        "chrome.exe",
        "msedge.exe",
        "brave.exe"
    };

    private const uint GwOwner = 4;

    /// <summary>
    /// Enumera todas las ventanas top-level de clase Chrome_WidgetWin_1 pertenecientes
    /// a procesos Chromium soportados (opcionalmente filtradas por PID específico).
    /// </summary>
    public IReadOnlyList<NativeWindowInfo> EnumerateBrowserWindows(uint? filterProcessId = null, bool includeHidden = true)
    {
        var results = new List<NativeWindowInfo>();
        var foreground = NativeMethods.GetForegroundWindow();

        NativeMethods.EnumWindows((hwnd, _) =>
        {
            if (!NativeMethods.IsWindow(hwnd))
            {
                return true;
            }

            bool visible = NativeMethods.IsWindowVisible(hwnd);
            if (!includeHidden && !visible)
            {
                return true;
            }

            NativeMethods.GetWindowThreadProcessId(hwnd, out uint pid);
            if (pid == 0 || (filterProcessId.HasValue && pid != filterProcessId.Value))
            {
                return true;
            }

            string className = GetWindowClassName(hwnd);
            if (!string.Equals(className, "Chrome_WidgetWin_1", StringComparison.Ordinal))
            {
                return true;
            }

            string? processName = TryGetProcessFileName(pid);
            if (string.IsNullOrEmpty(processName) || !SupportedBrowserProcesses.Contains(processName))
            {
                return true;
            }

            // Ignorar ventanas auxiliares sin dimensiones reales o tooltips/popups propietarios
            if (!IsTopLevelBrowserWindow(hwnd))
            {
                return true;
            }

            var bounds = GetAccurateWindowBounds(hwnd);
            if (bounds.Width <= 0 || bounds.Height <= 0)
            {
                return true;
            }

            uint dpi = NativeMethods.GetDpiForWindow(hwnd);
            if (dpi == 0)
            {
                dpi = 96;
            }

            long monitor = NativeMethods.MonitorFromWindow(hwnd, NativeMethods.MonitorDefaultToNearest).ToInt64();
            bool isTaskbarVisible = IsWindowShownInTaskbar(hwnd);

            results.Add(new NativeWindowInfo(
                Hwnd: hwnd.ToInt64(),
                ProcessId: pid,
                ProcessName: processName,
                ClassName: className,
                IsVisible: visible,
                IsTaskbarVisible: isTaskbarVisible,
                IsMinimized: NativeMethods.IsIconic(hwnd),
                IsMaximized: NativeMethods.IsZoomed(hwnd),
                IsForeground: hwnd == foreground,
                Left: bounds.Left,
                Top: bounds.Top,
                Width: bounds.Width,
                Height: bounds.Height,
                Dpi: dpi,
                MonitorHandle: monitor
            ));

            return true;
        }, IntPtr.Zero);

        return results;
    }

    /// <summary>
    /// Comprueba si un HWND sigue siendo una ventana válida de un navegador Chromium.
    /// </summary>
    public bool IsValidBrowserWindow(long hwndValue)
    {
        if (hwndValue == 0)
        {
            return false;
        }

        var hwnd = new IntPtr(hwndValue);
        if (!NativeMethods.IsWindow(hwnd))
        {
            return false;
        }

        if (!string.Equals(GetWindowClassName(hwnd), "Chrome_WidgetWin_1", StringComparison.Ordinal))
        {
            return false;
        }

        NativeMethods.GetWindowThreadProcessId(hwnd, out uint pid);
        var processName = TryGetProcessFileName(pid);
        return !string.IsNullOrEmpty(processName) && SupportedBrowserProcesses.Contains(processName);
    }

    public bool IsWindowVisible(long hwndValue)
    {
        if (hwndValue == 0)
        {
            return false;
        }

        var hwnd = new IntPtr(hwndValue);
        return NativeMethods.IsWindow(hwnd) && NativeMethods.IsWindowVisible(hwnd);
    }

    public bool IsWindowShownInTaskbar(long hwndValue)
    {
        if (hwndValue == 0)
        {
            return false;
        }

        return IsWindowShownInTaskbar(new IntPtr(hwndValue));
    }

    public long GetForegroundWindowHandle() => NativeMethods.GetForegroundWindow().ToInt64();

    /// <summary>
    /// Oculta una ventana de Chrome preservando su WINDOWPLACEMENT y monitor original.
    /// No cierra pestañas ni finaliza procesos.
    /// </summary>
    public WindowOperationResult HideWindow(long hwndValue)
    {
        if (!IsValidBrowserWindow(hwndValue))
        {
            return new WindowOperationResult(false, "INVALID_HWND", "La ventana ya no existe o no pertenece a un navegador soportado.");
        }

        var hwnd = new IntPtr(hwndValue);
        NativeMethods.GetWindowThreadProcessId(hwnd, out uint pid);

        var placement = new NativeMethods.WindowPlacement
        {
            Length = Marshal.SizeOf<NativeMethods.WindowPlacement>()
        };
        NativeMethods.GetWindowPlacement(hwnd, ref placement);

        bool wasMaximized = NativeMethods.IsZoomed(hwnd) || placement.ShowCmd == NativeMethods.SwShowMaximized;
        bool wasMinimized = NativeMethods.IsIconic(hwnd) || placement.ShowCmd == NativeMethods.SwShowMinimized;
        long monitor = NativeMethods.MonitorFromWindow(hwnd, NativeMethods.MonitorDefaultToNearest).ToInt64();

        var saved = new SavedWindowPlacement(
            Hwnd: hwndValue,
            ProcessId: pid,
            PreviousShowCmd: placement.ShowCmd,
            WasMaximized: wasMaximized,
            WasMinimized: wasMinimized,
            NormalLeft: placement.NormalPosition.Left,
            NormalTop: placement.NormalPosition.Top,
            NormalRight: placement.NormalPosition.Right,
            NormalBottom: placement.NormalPosition.Bottom,
            MonitorHandle: monitor,
            HiddenAtUtc: DateTimeOffset.UtcNow
        );

        NativeMethods.ShowWindow(hwnd, NativeMethods.SwHide);

        bool stillVisible = NativeMethods.IsWindowVisible(hwnd);
        return stillVisible
            ? new WindowOperationResult(false, "HIDE_FAILED", "Windows no permitió ocultar la ventana solicitada.", saved)
            : new WindowOperationResult(true, "HIDDEN", "Ventana ocultada correctamente sin cerrar sesión ni pestañas.", saved);
    }

    /// <summary>
    /// Restaura una ventana previamente oculta respetando estado maximizado/normal y monitor,
    /// e intenta activarla en primer plano con mecanismo de respaldo seguro.
    /// </summary>
    public WindowOperationResult RestoreAndActivateWindow(long hwndValue, SavedWindowPlacement? savedPlacement = null)
    {
        if (!IsValidBrowserWindow(hwndValue))
        {
            return new WindowOperationResult(false, "INVALID_HWND", "La ventana objetivo ya no está disponible.");
        }

        var hwnd = new IntPtr(hwndValue);

        int showCommand = savedPlacement?.WasMaximized == true || NativeMethods.IsZoomed(hwnd)
            ? NativeMethods.SwShowMaximized
            : NativeMethods.IsIconic(hwnd)
                ? NativeMethods.SwRestore
                : NativeMethods.SwShow;

        NativeMethods.ShowWindow(hwnd, showCommand);

        if (!NativeMethods.IsWindowVisible(hwnd))
        {
            // Intento de respaldo asíncrono si la cola del hilo estuvo ocupada
            NativeMethods.ShowWindowAsync(hwnd, showCommand);
            Thread.Sleep(40);
        }

        if (!NativeMethods.IsWindowVisible(hwnd))
        {
            return new WindowOperationResult(false, "RESTORE_FAILED", "No fue posible volver visible la ventana objetivo.");
        }

        bool activated = TryActivateWindowSafely(hwnd);
        return activated
            ? new WindowOperationResult(true, "RESTORED_AND_FOCUSED", "Ventana restaurada y activada en primer plano.")
            : new WindowOperationResult(true, "RESTORED_WITHOUT_FOCUS", "Ventana restaurada y visible; Windows restringió el foco automático.");
    }

    /// <summary>
    /// Restaura visibilidad sin forzar el robo agresivo de foco (usado en recuperación masiva).
    /// </summary>
    public WindowOperationResult RestoreVisibilityOnly(long hwndValue, SavedWindowPlacement? savedPlacement = null)
    {
        if (!IsValidBrowserWindow(hwndValue))
        {
            return new WindowOperationResult(false, "INVALID_HWND", "La ventana ya no existe.");
        }

        var hwnd = new IntPtr(hwndValue);
        int showCommand = savedPlacement?.WasMaximized == true
            ? NativeMethods.SwShowMaximized
            : NativeMethods.SwShowNoActivate;

        NativeMethods.ShowWindow(hwnd, showCommand);
        if (!NativeMethods.IsWindowVisible(hwnd))
        {
            NativeMethods.ShowWindow(hwnd, NativeMethods.SwShow);
        }

        bool visible = NativeMethods.IsWindowVisible(hwnd);
        return visible
            ? new WindowOperationResult(true, "RESTORED", "Ventana restaurada correctamente.")
            : new WindowOperationResult(false, "RESTORE_FAILED", "No fue posible restaurar la ventana.");
    }

    /// <summary>
    /// Obtiene el PID del proceso padre de un PID dado (p. ej., chrome.exe padre del host Native Messaging).
    /// </summary>
    public static uint? GetParentProcessId(uint processId)
    {
        IntPtr snapshot = NativeMethods.CreateToolhelp32Snapshot(NativeMethods.Th32csSnapProcess, 0);
        if (snapshot == IntPtr.Zero || snapshot == new IntPtr(-1))
        {
            return null;
        }

        try
        {
            var entry = new NativeMethods.ProcessEntry32
            {
                Size = (uint)Marshal.SizeOf<NativeMethods.ProcessEntry32>()
            };

            if (!NativeMethods.Process32First(snapshot, ref entry))
            {
                return null;
            }

            do
            {
                if (entry.ProcessId == processId)
                {
                    return entry.ParentProcessId;
                }
            } while (NativeMethods.Process32Next(snapshot, ref entry));

            return null;
        }
        finally
        {
            NativeMethods.CloseHandle(snapshot);
        }
    }

    /// <summary>
    /// Sube por la cadena de procesos padres hasta localizar el ejecutable de navegador Chromium.
    /// </summary>
    public static (uint ProcessId, string ProcessName)? FindAncestorBrowserProcess(uint startingPid, int maxDepth = 5)
    {
        uint current = startingPid;
        for (int depth = 0; depth < maxDepth; depth++)
        {
            uint? parent = GetParentProcessId(current);
            if (!parent.HasValue || parent.Value == 0 || parent.Value == current)
            {
                return null;
            }

            string? name = TryGetProcessFileName(parent.Value);
            if (!string.IsNullOrEmpty(name) && SupportedBrowserProcesses.Contains(name))
            {
                return (parent.Value, name);
            }

            current = parent.Value;
        }

        return null;
    }

    public static string? TryGetProcessFileName(uint processId)
    {
        IntPtr process = NativeMethods.OpenProcess(NativeMethods.ProcessQueryLimitedInformation, false, processId);
        if (process == IntPtr.Zero)
        {
            return null;
        }

        try
        {
            var buffer = new StringBuilder(512);
            int size = buffer.Capacity;
            if (!NativeMethods.QueryFullProcessImageName(process, 0, buffer, ref size))
            {
                return null;
            }

            return Path.GetFileName(buffer.ToString());
        }
        finally
        {
            NativeMethods.CloseHandle(process);
        }
    }

    private static bool TryActivateWindowSafely(IntPtr targetHwnd)
    {
        NativeMethods.AllowSetForegroundWindow(NativeMethods.AsfwAny);

        if (NativeMethods.SetForegroundWindow(targetHwnd))
        {
            NativeMethods.BringWindowToTop(targetHwnd);
            return NativeMethods.GetForegroundWindow() == targetHwnd;
        }

        IntPtr currentForeground = NativeMethods.GetForegroundWindow();
        uint currentThread = NativeMethods.GetCurrentThreadId();
        uint fgThread = currentForeground != IntPtr.Zero
            ? NativeMethods.GetWindowThreadProcessId(currentForeground, out _)
            : 0;
        uint targetThread = NativeMethods.GetWindowThreadProcessId(targetHwnd, out _);

        bool attachedFg = false;
        bool attachedTarget = false;
        try
        {
            if (fgThread != 0 && fgThread != currentThread)
            {
                attachedFg = NativeMethods.AttachThreadInput(currentThread, fgThread, true);
            }

            if (targetThread != 0 && targetThread != currentThread && targetThread != fgThread)
            {
                attachedTarget = NativeMethods.AttachThreadInput(currentThread, targetThread, true);
            }

            NativeMethods.BringWindowToTop(targetHwnd);
            NativeMethods.SetWindowPos(
                targetHwnd,
                NativeMethods.HwndTopMost,
                0,
                0,
                0,
                0,
                NativeMethods.SwpNoMove | NativeMethods.SwpNoSize | NativeMethods.SwpShowWindow);
            NativeMethods.SetWindowPos(
                targetHwnd,
                NativeMethods.HwndNoTopMost,
                0,
                0,
                0,
                0,
                NativeMethods.SwpNoMove | NativeMethods.SwpNoSize | NativeMethods.SwpShowWindow);
            NativeMethods.SetForegroundWindow(targetHwnd);
        }
        finally
        {
            if (attachedTarget)
            {
                NativeMethods.AttachThreadInput(currentThread, targetThread, false);
            }

            if (attachedFg)
            {
                NativeMethods.AttachThreadInput(currentThread, fgThread, false);
            }
        }

        return NativeMethods.GetForegroundWindow() == targetHwnd;
    }

    private static string GetWindowClassName(IntPtr hwnd)
    {
        var sb = new StringBuilder(128);
        int length = NativeMethods.GetClassName(hwnd, sb, sb.Capacity);
        return length > 0 ? sb.ToString(0, length) : string.Empty;
    }

    private static bool IsTopLevelBrowserWindow(IntPtr hwnd)
    {
        if (NativeMethods.GetWindow(hwnd, GwOwner) != IntPtr.Zero)
        {
            return false;
        }

        long exStyle = NativeMethods.GetWindowLongPtrSafe(hwnd, NativeMethods.GwlExStyle);
        if ((exStyle & NativeMethods.WsExToolWindow) != 0 && (exStyle & NativeMethods.WsExAppWindow) == 0)
        {
            return false;
        }

        if ((exStyle & NativeMethods.WsExNoActivate) != 0)
        {
            return false;
        }

        return true;
    }

    private static bool IsWindowShownInTaskbar(IntPtr hwnd)
    {
        if (!NativeMethods.IsWindow(hwnd) || !NativeMethods.IsWindowVisible(hwnd))
        {
            return false;
        }

        if (NativeMethods.GetWindow(hwnd, GwOwner) != IntPtr.Zero)
        {
            return false;
        }

        long exStyle = NativeMethods.GetWindowLongPtrSafe(hwnd, NativeMethods.GwlExStyle);
        if ((exStyle & NativeMethods.WsExToolWindow) != 0 && (exStyle & NativeMethods.WsExAppWindow) == 0)
        {
            return false;
        }

        // Verificar si está oculta por DWM (p. ej. escritorios virtuales)
        int cloaked = 0;
        if (NativeMethods.DwmGetWindowAttribute(hwnd, NativeMethods.DwmaCloaked, out cloaked, sizeof(int)) == 0 && cloaked != 0)
        {
            return false;
        }

        return true;
    }

    private static NativeMethods.Rect GetAccurateWindowBounds(IntPtr hwnd)
    {
        if (NativeMethods.DwmGetWindowAttribute(
                hwnd,
                NativeMethods.DwmaExtendedFrameBounds,
                out NativeMethods.Rect extended,
                Marshal.SizeOf<NativeMethods.Rect>()) == 0
            && extended.Width > 0
            && extended.Height > 0)
        {
            return extended;
        }

        NativeMethods.GetWindowRect(hwnd, out NativeMethods.Rect raw);
        return raw;
    }
}
