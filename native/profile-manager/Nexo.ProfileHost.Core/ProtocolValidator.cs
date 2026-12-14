using System.Text.RegularExpressions;

namespace Nexo.ProfileHost.Core;

public sealed record ValidationResult(bool IsValid, string Code, string Message);

/// <summary>
/// Validación estricta de todos los comandos e identificadores recibidos
/// por Named Pipe / Native Messaging.
/// </summary>
public static partial class ProtocolValidator
{
    private static readonly HashSet<string> AllowedCommandTypes = new(StringComparer.Ordinal)
    {
        "hello",
        "register_profile",
        "unregister_profile",
        "sync_state",
        "switch_profile",
        "set_mode",
        "show_all_temporarily",
        "restore_all_windows",
        "update_profile_meta",
        "reorder_profiles",
        "set_preferences",
        "get_status",
        "ping"
    };

    [GeneratedRegex(@"^[a-zA-Z0-9_-]{8,64}$", RegexOptions.CultureInvariant)]
    private static partial Regex InstallationIdRegex();

    [GeneratedRegex(@"^[a-p]{32}$", RegexOptions.CultureInvariant)]
    private static partial Regex ChromeExtensionIdRegex();

    [GeneratedRegex(@"^#[0-9a-fA-F]{6}$", RegexOptions.CultureInvariant)]
    private static partial Regex HexColorRegex();

    [GeneratedRegex(@"^[a-zA-Z0-9_\-]{1,24}$", RegexOptions.CultureInvariant)]
    private static partial Regex AvatarKeyRegex();

    public static bool IsValidInstallationId(string? value) =>
        !string.IsNullOrWhiteSpace(value) && InstallationIdRegex().IsMatch(value);

    public static bool IsValidChromeExtensionId(string? value) =>
        !string.IsNullOrWhiteSpace(value) && ChromeExtensionIdRegex().IsMatch(value);

    public static bool IsValidHexColor(string? value) =>
        !string.IsNullOrWhiteSpace(value) && HexColorRegex().IsMatch(value);

    public static string SanitizeProfileName(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return "Perfil";
        }

        var cleaned = new string(raw.Trim().Where(ch => !char.IsControl(ch)).ToArray());
        if (cleaned.Length == 0)
        {
            return "Perfil";
        }

        return cleaned.Length > 40 ? cleaned[..40] : cleaned;
    }

    public static string SanitizeAvatar(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return "user";
        }

        string trimmed = raw.Trim();
        if (AvatarKeyRegex().IsMatch(trimmed))
        {
            return trimmed;
        }

        // Permitir inicial corta segura (1-2 caracteres imprimibles sin control)
        string safe = new(trimmed.Where(ch => !char.IsControl(ch)).ToArray());
        if (safe.Length is >= 1 and <= 4)
        {
            return safe;
        }

        return "user";
    }

    public static ValidationResult ValidateCommand(
        IncomingCommand? command,
        IReadOnlySet<string> authorizedExtensionIds,
        bool requireAllowlistMatch = true)
    {
        if (command is null)
        {
            return new ValidationResult(false, "EMPTY_COMMAND", "Comando nulo o mal formado.");
        }

        if (!AllowedCommandTypes.Contains(command.Type))
        {
            return new ValidationResult(false, "UNKNOWN_COMMAND", "Tipo de comando no permitido.");
        }

        if (command.Type == "ping")
        {
            return new ValidationResult(true, "OK", "OK");
        }

        if (requireAllowlistMatch)
        {
            if (string.IsNullOrWhiteSpace(command.ExtensionId) ||
                !authorizedExtensionIds.Contains(command.ExtensionId))
            {
                return new ValidationResult(
                    false,
                    "UNAUTHORIZED_EXTENSION",
                    "La extensión emisora no se encuentra en la lista de orígenes autorizados.");
            }
        }

        if (!IsValidInstallationId(command.InstallationId))
        {
            return new ValidationResult(
                false,
                "INVALID_INSTALLATION_ID",
                "Identificador de instalación inválido.");
        }

        if (command.Type == "switch_profile" && !IsValidInstallationId(command.TargetInstallationId))
        {
            return new ValidationResult(
                false,
                "INVALID_TARGET_PROFILE",
                "Perfil destino inválido.");
        }

        if (command.Type == "set_mode" && !WindowModes.IsValid(command.Mode))
        {
            return new ValidationResult(
                false,
                "INVALID_MODE",
                "Modo de administración de ventanas no soportado.");
        }

        if (command.Type == "set_preferences" &&
            command.StartupBehavior is not null &&
            !StartupBehaviors.IsValid(command.StartupBehavior))
        {
            return new ValidationResult(
                false,
                "INVALID_STARTUP_BEHAVIOR",
                "Comportamiento de inicio no válido.");
        }

        if (command.Color is not null && !IsValidHexColor(command.Color))
        {
            return new ValidationResult(
                false,
                "INVALID_COLOR",
                "El color debe tener formato hexadecimal #RRGGBB.");
        }

        if (command.Windows is not null && command.Windows.Count > 32)
        {
            return new ValidationResult(
                false,
                "TOO_MANY_WINDOWS",
                "Cantidad de ventanas reportadas fuera de rango permitido.");
        }

        return new ValidationResult(true, "OK", "OK");
    }
}
