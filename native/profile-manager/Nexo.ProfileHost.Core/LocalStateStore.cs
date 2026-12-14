using System.Text;
using System.Text.Json;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Core;

/// <summary>
/// Persistencia local atómica en %LOCALAPPDATA%\NexoProfileManager sin permisos de administrador.
/// </summary>
public sealed class LocalStateStore
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public string DataDirectory { get; }
    public string ConfigPath => Path.Combine(DataDirectory, "config.json");
    public string ManagedWindowsPath => Path.Combine(DataDirectory, "managed-windows.json");
    public string AuthorizedExtensionsPath => Path.Combine(DataDirectory, "authorized-extensions.json");

    public LocalStateStore(string? customDirectory = null)
    {
        DataDirectory = string.IsNullOrWhiteSpace(customDirectory)
            ? Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "NexoProfileManager")
            : customDirectory;
        Directory.CreateDirectory(DataDirectory);
    }

    public PersistedHostConfig LoadConfig()
    {
        PersistedHostConfig config = new();
        try
        {
            if (File.Exists(ConfigPath))
            {
                string raw = File.ReadAllText(ConfigPath, Encoding.UTF8);
                var parsed = JsonSerializer.Deserialize<PersistedHostConfig>(raw, JsonOptions);
                if (parsed is not null)
                {
                    config = parsed;
                }
            }
        }
        catch
        {
            config = new PersistedHostConfig();
        }

        // Fusionar IDs autorizados generados por el instalador si existen
        foreach (string extId in LoadExternalAuthorizedExtensions())
        {
            if (!config.AuthorizedExtensionIds.Contains(extId, StringComparer.Ordinal))
            {
                config.AuthorizedExtensionIds.Add(extId);
            }
        }

        if (!WindowModes.IsValid(config.Mode))
        {
            config.Mode = WindowModes.Unified;
        }

        if (!StartupBehaviors.IsValid(config.StartupBehavior))
        {
            config.StartupBehavior = StartupBehaviors.KeepVisible;
        }

        config.Profiles ??= [];
        return config;
    }

    public void SaveConfig(PersistedHostConfig config)
    {
        WriteJsonAtomic(ConfigPath, config);
    }

    public ManagedWindowsSnapshot LoadManagedWindows()
    {
        try
        {
            if (File.Exists(ManagedWindowsPath))
            {
                string raw = File.ReadAllText(ManagedWindowsPath, Encoding.UTF8);
                var parsed = JsonSerializer.Deserialize<ManagedWindowsSnapshot>(raw, JsonOptions);
                if (parsed is not null)
                {
                    return parsed;
                }
            }
        }
        catch
        {
            // Ignorar archivo dañado y continuar con lista vacía
        }

        return new ManagedWindowsSnapshot(1, DateTimeOffset.UtcNow, []);
    }

    public void SaveManagedWindows(IReadOnlyCollection<SavedWindowPlacement> hiddenWindows)
    {
        var snapshot = new ManagedWindowsSnapshot(1, DateTimeOffset.UtcNow, hiddenWindows.ToList());
        WriteJsonAtomic(ManagedWindowsPath, snapshot);
    }

    public IReadOnlyList<string> LoadExternalAuthorizedExtensions()
    {
        try
        {
            if (!File.Exists(AuthorizedExtensionsPath))
            {
                return [];
            }

            string raw = File.ReadAllText(AuthorizedExtensionsPath, Encoding.UTF8);
            var parsed = JsonSerializer.Deserialize<List<string>>(raw, JsonOptions);
            return parsed?
                .Where(id => !string.IsNullOrWhiteSpace(id))
                .Select(id => id.Trim())
                .Distinct(StringComparer.Ordinal)
                .ToList() ?? [];
        }
        catch
        {
            return [];
        }
    }

    private static void WriteJsonAtomic<T>(string targetPath, T payload)
    {
        string? dir = Path.GetDirectoryName(targetPath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        string tempPath = $"{targetPath}.{Guid.NewGuid():N}.tmp";
        string json = JsonSerializer.Serialize(payload, JsonOptions);
        File.WriteAllText(tempPath, json, Encoding.UTF8);
        File.Move(tempPath, targetPath, overwrite: true);
    }
}
