namespace Nexo.ProfileHost.Win32;

/// <summary>
/// Metadatos técnicos no sensibles de una ventana de navegador en Windows.
/// No incluye títulos ni URLs para evitar identificación por título y proteger la privacidad.
/// </summary>
public sealed record NativeWindowInfo(
    long Hwnd,
    uint ProcessId,
    string ProcessName,
    string ClassName,
    bool IsVisible,
    bool IsTaskbarVisible,
    bool IsMinimized,
    bool IsMaximized,
    bool IsForeground,
    int Left,
    int Top,
    int Width,
    int Height,
    uint Dpi,
    long MonitorHandle
);

/// <summary>
/// Estado guardado de una ventana antes de ocultarla para restaurarla
/// exactamente en su monitor y estado (normal o maximizado).
/// </summary>
public sealed record SavedWindowPlacement(
    long Hwnd,
    uint ProcessId,
    int PreviousShowCmd,
    bool WasMaximized,
    bool WasMinimized,
    int NormalLeft,
    int NormalTop,
    int NormalRight,
    int NormalBottom,
    long MonitorHandle,
    DateTimeOffset HiddenAtUtc
);

public sealed record WindowOperationResult(
    bool Success,
    string Code,
    string Message,
    SavedWindowPlacement? SavedPlacement = null
);
