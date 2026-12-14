using System.Text;

namespace Nexo.ProfileHost.Core;

/// <summary>
/// Registro técnico local libre de información sensible (jamás registra URLs,
/// títulos de pestañas, cookies, contraseñas ni tokens).
/// </summary>
public sealed class SanitizedLogger
{
    private const long MaxLogBytes = 1024 * 1024;
    private readonly string _logPath;
    private readonly object _sync = new();

    public SanitizedLogger(string dataDirectory)
    {
        string logsDir = Path.Combine(dataDirectory, "logs");
        Directory.CreateDirectory(logsDir);
        _logPath = Path.Combine(logsDir, "profile-manager-host.log");
    }

    public string LogFilePath => _logPath;

    public void Info(string eventCode, string details) => Write("INFO", eventCode, details);
    public void Warn(string eventCode, string details) => Write("WARN", eventCode, details);
    public void Error(string eventCode, string details) => Write("ERROR", eventCode, details);

    public static string RedactInstallationId(string? id)
    {
        if (string.IsNullOrWhiteSpace(id))
        {
            return "none";
        }

        return id.Length <= 8 ? id : $"{id[..8]}...";
    }

    private void Write(string level, string eventCode, string details)
    {
        string safeEvent = SanitizeSingleLine(eventCode, 64);
        string safeDetails = SanitizeSingleLine(details, 300);
        string line = $"{DateTimeOffset.UtcNow:O} [{level}] [{safeEvent}] {safeDetails}{Environment.NewLine}";

        lock (_sync)
        {
            try
            {
                if (File.Exists(_logPath) && new FileInfo(_logPath).Length > MaxLogBytes)
                {
                    string rotated = _logPath + ".prev";
                    File.Move(_logPath, rotated, overwrite: true);
                }

                File.AppendAllText(_logPath, line, Encoding.UTF8);
            }
            catch
            {
                // El registro técnico jamás debe interrumpir el control de ventanas
            }
        }
    }

    private static string SanitizeSingleLine(string value, int maxLen)
    {
        if (string.IsNullOrEmpty(value))
        {
            return string.Empty;
        }

        var sb = new StringBuilder(Math.Min(value.Length, maxLen));
        foreach (char ch in value)
        {
            if (sb.Length >= maxLen)
            {
                break;
            }

            if (!char.IsControl(ch))
            {
                sb.Append(ch);
            }
            else if (ch is '\r' or '\n' or '\t')
            {
                sb.Append(' ');
            }
        }

        return sb.ToString();
    }
}
