using System.Text.Json.Serialization;
using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Core;

public static class ProfileManagerConstants
{
    public const string HostName = "com.nexo.profile_manager";
    public const string HostVersion = "1.0.0";
    public const string PipeBaseName = "nexo-profile-manager-v1";
    public const int MaxMessageBytes = 512 * 1024;
}

public static class WindowModes
{
    public const string Unified = "unified";
    public const string Traditional = "traditional";
    public const string Recovery = "recovery";

    public static bool IsValid(string? mode) =>
        mode is Unified or Traditional or Recovery;
}

public static class StartupBehaviors
{
    public const string KeepVisible = "keep_visible";
    public const string ApplyUnified = "apply_unified";
    public const string Traditional = "traditional";

    public static bool IsValid(string? value) =>
        value is KeepVisible or ApplyUnified or Traditional;
}

public sealed record ChromeWindowDescriptor
{
    [JsonPropertyName("windowId")]
    public int WindowId { get; init; }

    [JsonPropertyName("focused")]
    public bool Focused { get; init; }

    [JsonPropertyName("state")]
    public string State { get; init; } = "normal";

    [JsonPropertyName("left")]
    public int Left { get; init; }

    [JsonPropertyName("top")]
    public int Top { get; init; }

    [JsonPropertyName("width")]
    public int Width { get; init; }

    [JsonPropertyName("height")]
    public int Height { get; init; }

    [JsonPropertyName("tabCount")]
    public int TabCount { get; init; }

    [JsonPropertyName("activeTabId")]
    public int? ActiveTabId { get; init; }
}

/// <summary>
/// Mensaje entrante desde el Bridge / Extensión hacia el Coordinador.
/// Solo transporta metadatos técnicos mínimos (nunca URLs, títulos ni credenciales).
/// </summary>
public sealed record IncomingCommand
{
    [JsonPropertyName("type")]
    public string Type { get; init; } = string.Empty;

    [JsonPropertyName("requestId")]
    public string? RequestId { get; init; }

    [JsonPropertyName("installationId")]
    public string InstallationId { get; init; } = string.Empty;

    [JsonPropertyName("extensionId")]
    public string ExtensionId { get; init; } = string.Empty;

    [JsonPropertyName("extensionVersion")]
    public string? ExtensionVersion { get; init; }

    [JsonPropertyName("browserPid")]
    public uint? BrowserPid { get; init; }

    [JsonPropertyName("browserName")]
    public string? BrowserName { get; init; }

    [JsonPropertyName("name")]
    public string? Name { get; init; }

    [JsonPropertyName("color")]
    public string? Color { get; init; }

    [JsonPropertyName("avatar")]
    public string? Avatar { get; init; }

    [JsonPropertyName("targetInstallationId")]
    public string? TargetInstallationId { get; init; }

    [JsonPropertyName("mode")]
    public string? Mode { get; init; }

    [JsonPropertyName("enabled")]
    public bool? Enabled { get; init; }

    [JsonPropertyName("startupBehavior")]
    public string? StartupBehavior { get; init; }

    [JsonPropertyName("windowsAutostart")]
    public bool? WindowsAutostart { get; init; }

    [JsonPropertyName("orderedInstallationIds")]
    public List<string>? OrderedInstallationIds { get; init; }

    [JsonPropertyName("tabCount")]
    public int? TabCount { get; init; }

    [JsonPropertyName("activeTabId")]
    public int? ActiveTabId { get; init; }

    [JsonPropertyName("isFocused")]
    public bool? IsFocused { get; init; }

    [JsonPropertyName("windows")]
    public List<ChromeWindowDescriptor>? Windows { get; init; }
}

public sealed record OutgoingEnvelope
{
    [JsonPropertyName("type")]
    public string Type { get; init; } = string.Empty;

    [JsonPropertyName("requestId")]
    public string? RequestId { get; init; }

    [JsonPropertyName("ok")]
    public bool Ok { get; init; }

    [JsonPropertyName("code")]
    public string Code { get; init; } = string.Empty;

    [JsonPropertyName("message")]
    public string Message { get; init; } = string.Empty;

    [JsonPropertyName("snapshot")]
    public HostStateSnapshot? Snapshot { get; init; }
}

public sealed record ProfilePublicView
{
    [JsonPropertyName("installationId")]
    public string InstallationId { get; init; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; init; } = string.Empty;

    [JsonPropertyName("color")]
    public string Color { get; init; } = "#2563eb";

    [JsonPropertyName("avatar")]
    public string Avatar { get; init; } = "briefcase";

    [JsonPropertyName("order")]
    public int Order { get; init; }

    [JsonPropertyName("tabCount")]
    public int TabCount { get; init; }

    [JsonPropertyName("windowCount")]
    public int WindowCount { get; init; }

    [JsonPropertyName("boundWindowCount")]
    public int BoundWindowCount { get; init; }

    [JsonPropertyName("hiddenWindowCount")]
    public int HiddenWindowCount { get; init; }

    [JsonPropertyName("status")]
    public string Status { get; init; } = "disconnected"; // active | inactive | disconnected

    [JsonPropertyName("lastActiveTabId")]
    public int? LastActiveTabId { get; init; }

    [JsonPropertyName("lastSeenAtUtc")]
    public DateTimeOffset LastSeenAtUtc { get; init; }
}

public sealed record HostStateSnapshot
{
    [JsonPropertyName("hostVersion")]
    public string HostVersion { get; init; } = ProfileManagerConstants.HostVersion;

    [JsonPropertyName("connected")]
    public bool Connected { get; init; } = true;

    [JsonPropertyName("pipeSecured")]
    public bool PipeSecured { get; init; } = true;

    [JsonPropertyName("enabled")]
    public bool Enabled { get; init; } = true;

    [JsonPropertyName("mode")]
    public string Mode { get; init; } = WindowModes.Unified;

    [JsonPropertyName("temporaryShowAll")]
    public bool TemporaryShowAll { get; init; }

    [JsonPropertyName("activeProfileId")]
    public string? ActiveProfileId { get; init; }

    [JsonPropertyName("startupBehavior")]
    public string StartupBehavior { get; init; } = StartupBehaviors.KeepVisible;

    [JsonPropertyName("windowsAutostart")]
    public bool WindowsAutostart { get; init; }

    [JsonPropertyName("hiddenWindowsTotal")]
    public int HiddenWindowsTotal { get; init; }

    [JsonPropertyName("lastRecoveryAtUtc")]
    public DateTimeOffset? LastRecoveryAtUtc { get; init; }

    [JsonPropertyName("profiles")]
    public List<ProfilePublicView> Profiles { get; init; } = [];
}

public sealed class PersistedProfileRecord
{
    [JsonPropertyName("installationId")]
    public string InstallationId { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("color")]
    public string Color { get; set; } = "#2563eb";

    [JsonPropertyName("avatar")]
    public string Avatar { get; set; } = "user";

    [JsonPropertyName("order")]
    public int Order { get; set; }

    [JsonPropertyName("lastActiveTabId")]
    public int? LastActiveTabId { get; set; }

    [JsonPropertyName("createdAtUtc")]
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;

    [JsonPropertyName("lastSeenAtUtc")]
    public DateTimeOffset LastSeenAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class PersistedHostConfig
{
    [JsonPropertyName("version")]
    public int Version { get; set; } = 1;

    [JsonPropertyName("enabled")]
    public bool Enabled { get; set; } = true;

    [JsonPropertyName("mode")]
    public string Mode { get; set; } = WindowModes.Unified;

    [JsonPropertyName("startupBehavior")]
    public string StartupBehavior { get; set; } = StartupBehaviors.KeepVisible;

    [JsonPropertyName("activeProfileId")]
    public string? ActiveProfileId { get; set; }

    [JsonPropertyName("authorizedExtensionIds")]
    public List<string> AuthorizedExtensionIds { get; set; } = [];

    [JsonPropertyName("profiles")]
    public List<PersistedProfileRecord> Profiles { get; set; } = [];
}

public sealed record ManagedWindowsSnapshot(
    int Version,
    DateTimeOffset UpdatedAtUtc,
    List<SavedWindowPlacement> HiddenWindows
);
