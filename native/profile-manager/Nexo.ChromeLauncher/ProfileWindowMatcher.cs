using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Nexo.ProfileHost.Win32;

namespace Nexo.ChromeLauncher;

public sealed class LauncherProfileRecord
{
    [JsonPropertyName("aumid")]
    public string? Aumid { get; set; }

    [JsonPropertyName("hwnds")]
    public List<long> Hwnds { get; set; } = new();
}

public sealed class LauncherState
{
    [JsonPropertyName("profiles")]
    public Dictionary<string, LauncherProfileRecord> Profiles { get; set; } =
        new(StringComparer.OrdinalIgnoreCase);
}

/// <summary>
/// Persiste de forma local y segura los HWND y AppUserModelID conocidos por perfil
/// para reutilizar la ventana activa al abrir el acceso directo de Nexo Chrome.
/// </summary>
public static class LauncherStateStore
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true
    };

    public static string GetStateFilePath()
    {
        string dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "NexoProfileManager");
        return Path.Combine(dir, "launcher-state.json");
    }

    public static LauncherState Load(string? path = null)
    {
        string filePath = path ?? GetStateFilePath();
        try
        {
            if (!File.Exists(filePath))
            {
                return new LauncherState();
            }

            string json = File.ReadAllText(filePath, Encoding.UTF8);
            var loaded = JsonSerializer.Deserialize<LauncherState>(json, JsonOptions);
            if (loaded is null)
            {
                return new LauncherState();
            }

            // Reconstruir diccionario con comparador insensible a mayúsculas
            var normalized = new LauncherState();
            foreach (var kv in loaded.Profiles)
            {
                normalized.Profiles[kv.Key] = kv.Value ?? new LauncherProfileRecord();
            }
            return normalized;
        }
        catch
        {
            return new LauncherState();
        }
    }

    public static void RecordWindow(
        LauncherState state,
        string profileDirectory,
        long hwnd,
        string? aumid,
        IEnumerable<long>? currentlyValidHwnds = null)
    {
        if (hwnd == 0 || string.IsNullOrWhiteSpace(profileDirectory))
        {
            return;
        }

        if (!state.Profiles.TryGetValue(profileDirectory, out var record))
        {
            record = new LauncherProfileRecord();
            state.Profiles[profileDirectory] = record;
        }

        if (!string.IsNullOrWhiteSpace(aumid))
        {
            record.Aumid = aumid.Trim();
        }

        HashSet<long>? validSet = currentlyValidHwnds is not null
            ? new HashSet<long>(currentlyValidHwnds)
            : null;

        record.Hwnds.RemoveAll(h => h == 0 || h == hwnd || (validSet is not null && !validSet.Contains(h)));
        record.Hwnds.Insert(0, hwnd);

        if (record.Hwnds.Count > 12)
        {
            record.Hwnds.RemoveRange(12, record.Hwnds.Count - 12);
        }
    }

    public static void Save(LauncherState state, string? path = null)
    {
        string filePath = path ?? GetStateFilePath();
        try
        {
            string? dir = Path.GetDirectoryName(filePath);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            string json = JsonSerializer.Serialize(state, JsonOptions);
            string tempPath = filePath + ".tmp";
            File.WriteAllText(tempPath, json, Encoding.UTF8);
            File.Move(tempPath, filePath, overwrite: true);
        }
        catch
        {
            // No interrumpir el lanzamiento por fallos no críticos de persistencia
        }
    }
}

/// <summary>
/// Lee la propiedad System.AppUserModel.ID (PKEY_AppUserModel_ID) asignada por Chrome
/// a cada ventana top-level para distinguir perfiles sin depender del título de la ventana.
/// </summary>
public static class WindowAumidReader
{
    private static readonly Guid IidPropertyStore = new("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
    private static readonly PropertyKey PkeyAppUserModelId = new()
    {
        Fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
        Pid = 5
    };

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    private struct PropertyKey
    {
        public Guid Fmtid;
        public uint Pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PropVariant
    {
        public ushort Vt;
        public ushort Reserved1;
        public ushort Reserved2;
        public ushort Reserved3;
        public IntPtr Ptr;
        public IntPtr Ptr2;
    }

    [ComImport]
    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint cProps);
        [PreserveSig] int GetAt(uint iProp, out PropertyKey pkey);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant pv);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant pv);
        [PreserveSig] int Commit();
    }

    [DllImport("shell32.dll")]
    private static extern int SHGetPropertyStoreForWindow(
        IntPtr hwnd,
        ref Guid riid,
        out IPropertyStore ppv);

    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref PropVariant pvar);

    public static string? TryGetWindowAppUserModelId(long hwndValue)
    {
        if (hwndValue == 0)
        {
            return null;
        }

        IPropertyStore? store = null;
        try
        {
            Guid iid = IidPropertyStore;
            int hr = SHGetPropertyStoreForWindow(new IntPtr(hwndValue), ref iid, out store);
            if (hr != 0 || store is null)
            {
                return null;
            }

            PropertyKey key = PkeyAppUserModelId;
            if (store.GetValue(ref key, out PropVariant pv) != 0)
            {
                return null;
            }

            try
            {
                // VT_LPWSTR = 31
                if (pv.Vt == 31 && pv.Ptr != IntPtr.Zero)
                {
                    return Marshal.PtrToStringUni(pv.Ptr);
                }

                return null;
            }
            finally
            {
                PropVariantClear(ref pv);
            }
        }
        catch
        {
            return null;
        }
        finally
        {
            if (store is not null)
            {
                Marshal.ReleaseComObject(store);
            }
        }
    }
}

/// <summary>
/// Empareja ventanas abiertas de Chrome con un perfil específico sin usar títulos de página.
/// </summary>
public static class ProfileWindowMatcher
{
    public static string NormalizeProfileToken(string profileDirectory)
    {
        if (string.IsNullOrWhiteSpace(profileDirectory))
        {
            return "Default";
        }

        var sb = new StringBuilder(profileDirectory.Length);
        foreach (char c in profileDirectory)
        {
            if (char.IsLetterOrDigit(c))
            {
                sb.Append(c);
            }
        }

        return sb.Length > 0 ? sb.ToString() : "Default";
    }

    /// <summary>
    /// Determina si el AppUserModelID de una ventana de Chrome pertenece explícitamente a OTRO perfil.
    /// </summary>
    public static bool IsExplicitlyDifferentProfileAumid(
        string? aumid,
        string profileDirectory,
        string? learnedAumid = null)
    {
        if (string.IsNullOrWhiteSpace(aumid))
        {
            return false;
        }

        if (!string.IsNullOrWhiteSpace(learnedAumid) &&
            string.Equals(aumid.Trim(), learnedAumid.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        string trimmed = aumid.Trim();
        string normTarget = NormalizeProfileToken(profileDirectory);
        bool targetIsDefault = string.Equals(profileDirectory.Trim(), "Default", StringComparison.OrdinalIgnoreCase);

        if (targetIsDefault)
        {
            // En Chromium, otros perfiles llevan sufijos como .Profile1, .Profile 1, .Guest, .UserData.Profile2
            if (trimmed.EndsWith(".Default", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            if (trimmed.Contains(".Profile", StringComparison.OrdinalIgnoreCase) ||
                trimmed.Contains(".Guest", StringComparison.OrdinalIgnoreCase) ||
                trimmed.Contains(".SystemProfile", StringComparison.OrdinalIgnoreCase) ||
                trimmed.Contains(".UserData.", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            return false;
        }

        // Si buscamos un perfil no-Default (p. ej. "Profile 1"), un AUMID sin sufijo de ese perfil es otro perfil
        return !DoesAumidMatchProfile(trimmed, profileDirectory, learnedAumid);
    }

    /// <summary>
    /// Determina si un AppUserModelID de ventana de Chrome corresponde al perfil solicitado.
    /// </summary>
    public static bool DoesAumidMatchProfile(
        string? aumid,
        string profileDirectory,
        string? learnedAumid = null)
    {
        if (string.IsNullOrWhiteSpace(profileDirectory))
        {
            return false;
        }

        string targetRaw = profileDirectory.Trim();
        string targetNorm = NormalizeProfileToken(targetRaw);
        bool targetIsDefault = string.Equals(targetRaw, "Default", StringComparison.OrdinalIgnoreCase);

        if (string.IsNullOrWhiteSpace(aumid))
        {
            // Si Chrome no estableció propiedad AUMID a nivel de ventana, solo puede asumirse Default como respaldo
            return targetIsDefault;
        }

        string trimmed = aumid.Trim();

        if (!string.IsNullOrWhiteSpace(learnedAumid) &&
            string.Equals(trimmed, learnedAumid.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        if (targetIsDefault)
        {
            if (string.Equals(trimmed, "Chrome", StringComparison.OrdinalIgnoreCase) ||
                trimmed.EndsWith(".Default", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            // Instalación por usuario o canal Chrome.<hashInstalacion> sin sufijo de perfil secundario
            if (trimmed.StartsWith("Chrome.", StringComparison.OrdinalIgnoreCase) &&
                !trimmed.Contains(".Profile", StringComparison.OrdinalIgnoreCase) &&
                !trimmed.Contains(".Guest", StringComparison.OrdinalIgnoreCase) &&
                !trimmed.Contains(".SystemProfile", StringComparison.OrdinalIgnoreCase) &&
                !trimmed.Contains(".UserData.", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            return false;
        }

        // Perfil secundario (ej: "Profile 1" -> ".Profile1", ".UserData.Profile1", ".Profile 1")
        return trimmed.EndsWith(".UserData." + targetNorm, StringComparison.OrdinalIgnoreCase) ||
               trimmed.EndsWith("." + targetNorm, StringComparison.OrdinalIgnoreCase) ||
               trimmed.EndsWith("." + targetRaw, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Localiza la ventana existente más adecuada de Chrome para el perfil indicado.
    /// Devuelve 0 si el perfil no tiene ninguna ventana abierta actualmente.
    /// </summary>
    public static long FindExistingWindowForProfile(
        string profileDirectory,
        IReadOnlyList<NativeWindowInfo> allBrowserWindows,
        LauncherState state,
        Func<long, string?> aumidReader)
    {
        var chromeWindows = allBrowserWindows
            .Where(w => w.ProcessName.Equals("chrome.exe", StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (chromeWindows.Count == 0)
        {
            return 0;
        }

        var byHwnd = chromeWindows.ToDictionary(w => w.Hwnd);
        state.Profiles.TryGetValue(profileDirectory, out var record);
        string? learnedAumid = record?.Aumid;

        // 1. Verificar primero ventanas registradas previamente para este perfil (más reciente primero)
        if (record is not null && record.Hwnds.Count > 0)
        {
            foreach (long trackedHwnd in record.Hwnds)
            {
                if (!byHwnd.TryGetValue(trackedHwnd, out var win))
                {
                    continue;
                }

                string? aumid = aumidReader(win.Hwnd);
                if (IsExplicitlyDifferentProfileAumid(aumid, profileDirectory, learnedAumid))
                {
                    continue;
                }

                return win.Hwnd;
            }
        }

        // 2. Identificar ventanas cuya propiedad AppUserModelID corresponda al perfil
        var trackedByOtherProfiles = new HashSet<long>();
        foreach (var kv in state.Profiles)
        {
            if (string.Equals(kv.Key, profileDirectory, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            foreach (long h in kv.Value.Hwnds)
            {
                trackedByOtherProfiles.Add(h);
            }
        }

        var matched = new List<NativeWindowInfo>();
        foreach (var win in chromeWindows)
        {
            if (trackedByOtherProfiles.Contains(win.Hwnd))
            {
                continue;
            }

            // Ignorar ventanas auxiliares sin presencia en barra de tareas salvo que estén ocultas a propósito
            if (win.IsVisible && !win.IsTaskbarVisible)
            {
                continue;
            }

            string? aumid = aumidReader(win.Hwnd);
            if (DoesAumidMatchProfile(aumid, profileDirectory, learnedAumid))
            {
                matched.Add(win);
            }
        }

        if (matched.Count == 0)
        {
            return 0;
        }

        // Priorizar ventana visible y activa/no minimizada, luego minimizada, luego oculta
        var best = matched
            .OrderByDescending(w => w.IsForeground)
            .ThenByDescending(w => w.IsVisible && !w.IsMinimized)
            .ThenByDescending(w => w.IsVisible)
            .First();

        return best.Hwnd;
    }
}
