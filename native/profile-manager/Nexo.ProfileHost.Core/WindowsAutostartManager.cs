using Microsoft.Win32;

namespace Nexo.ProfileHost.Core;

public interface IAutostartManager
{
    bool IsEnabled();
    bool SetEnabled(bool enabled);
}

/// <summary>
/// Administra el inicio automático con Windows únicamente bajo HKCU (sin permisos de administrador).
/// </summary>
public sealed class WindowsAutostartManager : IAutostartManager
{
    private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string ValueName = "NexoProfileManagerCoordinator";
    private readonly string _executablePath;

    public WindowsAutostartManager(string? executablePath = null)
    {
        _executablePath = string.IsNullOrWhiteSpace(executablePath)
            ? Environment.ProcessPath ?? string.Empty
            : executablePath;
    }

    public bool IsEnabled()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: false);
            var raw = key?.GetValue(ValueName) as string;
            return !string.IsNullOrWhiteSpace(raw);
        }
        catch
        {
            return false;
        }
    }

    public bool SetEnabled(bool enabled)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: true)
                ?? Registry.CurrentUser.CreateSubKey(RunKeyPath);
            if (key is null)
            {
                return false;
            }

            if (enabled)
            {
                if (string.IsNullOrWhiteSpace(_executablePath))
                {
                    return false;
                }

                key.SetValue(ValueName, $"\"{_executablePath}\" --tray", RegistryValueKind.String);
            }
            else
            {
                key.DeleteValue(ValueName, throwOnMissingValue: false);
            }

            return true;
        }
        catch
        {
            return false;
        }
    }
}
