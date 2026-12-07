using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Core;

/// <summary>
/// Abstracción sobre las operaciones de ventanas de Windows para permitir
/// pruebas unitarias deterministas sin depender de un escritorio físico.
/// </summary>
public interface IWindowController
{
    IReadOnlyList<NativeWindowInfo> EnumerateBrowserWindows(uint? filterProcessId = null, bool includeHidden = true);
    bool IsValidBrowserWindow(long hwndValue);
    bool IsWindowVisible(long hwndValue);
    bool IsWindowShownInTaskbar(long hwndValue);
    long GetForegroundWindowHandle();
    WindowOperationResult HideWindow(long hwndValue);
    WindowOperationResult RestoreAndActivateWindow(long hwndValue, SavedWindowPlacement? savedPlacement = null);
    WindowOperationResult RestoreVisibilityOnly(long hwndValue, SavedWindowPlacement? savedPlacement = null);
}

public sealed class Win32WindowControllerAdapter : IWindowController
{
    private readonly Win32WindowController _inner = new();

    public IReadOnlyList<NativeWindowInfo> EnumerateBrowserWindows(uint? filterProcessId = null, bool includeHidden = true) =>
        _inner.EnumerateBrowserWindows(filterProcessId, includeHidden);

    public bool IsValidBrowserWindow(long hwndValue) => _inner.IsValidBrowserWindow(hwndValue);
    public bool IsWindowVisible(long hwndValue) => _inner.IsWindowVisible(hwndValue);
    public bool IsWindowShownInTaskbar(long hwndValue) => _inner.IsWindowShownInTaskbar(hwndValue);
    public long GetForegroundWindowHandle() => _inner.GetForegroundWindowHandle();
    public WindowOperationResult HideWindow(long hwndValue) => _inner.HideWindow(hwndValue);

    public WindowOperationResult RestoreAndActivateWindow(long hwndValue, SavedWindowPlacement? savedPlacement = null) =>
        _inner.RestoreAndActivateWindow(hwndValue, savedPlacement);

    public WindowOperationResult RestoreVisibilityOnly(long hwndValue, SavedWindowPlacement? savedPlacement = null) =>
        _inner.RestoreVisibilityOnly(hwndValue, savedPlacement);
}
