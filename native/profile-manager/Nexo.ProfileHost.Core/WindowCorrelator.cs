using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Core;

/// <summary>
/// Correlaciona de forma verificable las ventanas de Chrome reportadas por cada
/// instalación con sus HWNDs reales en Windows SIN utilizar títulos de ventanas.
/// </summary>
public sealed class WindowCorrelator
{
    private readonly IWindowController _controller;

    public WindowCorrelator(IWindowController controller)
    {
        _controller = controller;
    }

    /// <summary>
    /// Actualiza el mapa (chromeWindowId -> HWND) de una instalación dada,
    /// respetando vínculos ya existentes de otras instalaciones.
    /// </summary>
    public Dictionary<int, long> CorrelateProfileWindows(
        uint? browserPid,
        IReadOnlyList<ChromeWindowDescriptor> reportedWindows,
        IReadOnlyDictionary<int, long> existingBindingsForProfile,
        IReadOnlySet<long> hwndsClaimedByOtherProfiles)
    {
        var updated = new Dictionary<int, long>();
        var activeReportedIds = reportedWindows.Select(w => w.WindowId).ToHashSet();

        // 1. Conservar vínculos previos cuyo HWND siga siendo válido y cuya ventana siga abierta en Chrome
        foreach (var (chromeWinId, hwnd) in existingBindingsForProfile)
        {
            if (activeReportedIds.Contains(chromeWinId)
                && !hwndsClaimedByOtherProfiles.Contains(hwnd)
                && _controller.IsValidBrowserWindow(hwnd))
            {
                updated[chromeWinId] = hwnd;
            }
        }

        var unresolved = reportedWindows
            .Where(w => !updated.ContainsKey(w.WindowId))
            .ToList();

        if (unresolved.Count == 0)
        {
            return updated;
        }

        var allNative = _controller.EnumerateBrowserWindows(browserPid, includeHidden: true);
        var claimed = new HashSet<long>(hwndsClaimedByOtherProfiles);
        foreach (long boundHwnd in updated.Values)
        {
            claimed.Add(boundHwnd);
        }

        var freeCandidates = allNative
            .Where(n => !claimed.Contains(n.Hwnd))
            .ToList();

        if (freeCandidates.Count == 0)
        {
            return updated;
        }

        // 2. Vínculo primario inequívoco: ventana con focused=true <-> GetForegroundWindow()
        long foregroundHwnd = _controller.GetForegroundWindowHandle();
        var focusedReported = unresolved.FirstOrDefault(w => w.Focused);
        if (focusedReported is not null && foregroundHwnd != 0)
        {
            var fgMatch = freeCandidates.FirstOrDefault(c => c.Hwnd == foregroundHwnd);
            if (fgMatch is not null)
            {
                updated[focusedReported.WindowId] = fgMatch.Hwnd;
                claimed.Add(fgMatch.Hwnd);
                freeCandidates.Remove(fgMatch);
                unresolved.Remove(focusedReported);
            }
        }

        if (unresolved.Count == 0 || freeCandidates.Count == 0)
        {
            return updated;
        }

        // 3. Caso directo sin ambigüedad: exactamente 1 ventana sin vincular y 1 HWND libre en el mismo PID
        if (unresolved.Count == 1 && freeCandidates.Count == 1)
        {
            updated[unresolved[0].WindowId] = freeCandidates[0].Hwnd;
            return updated;
        }

        // 4. Desempate geométrico ajustado por DPI + estado (maximizado/minimizado/normal)
        // Solo se enlaza si existe un único ganador claro (jamás se adivina ni se usan títulos).
        foreach (var win in unresolved.ToList())
        {
            var scored = freeCandidates
                .Select(c => (Candidate: c, Score: ComputeGeometryScore(win, c)))
                .Where(x => x.Score >= 0)
                .OrderByDescending(x => x.Score)
                .ToList();

            if (scored.Count == 0)
            {
                continue;
            }

            // Requerir margen estricto sobre el segundo candidato para evitar enlaces ambiguos
            bool isUniqueWinner = scored.Count == 1 || (scored[0].Score - scored[1].Score >= 25);
            if (isUniqueWinner && scored[0].Score >= 60)
            {
                updated[win.WindowId] = scored[0].Candidate.Hwnd;
                claimed.Add(scored[0].Candidate.Hwnd);
                freeCandidates.Remove(scored[0].Candidate);
                unresolved.Remove(win);
            }
        }

        return updated;
    }

    private static int ComputeGeometryScore(ChromeWindowDescriptor chromeWin, NativeWindowInfo nativeWin)
    {
        bool chromeMaximized = string.Equals(chromeWin.State, "maximized", StringComparison.OrdinalIgnoreCase);
        bool chromeMinimized = string.Equals(chromeWin.State, "minimized", StringComparison.OrdinalIgnoreCase);

        if (chromeMinimized != nativeWin.IsMinimized)
        {
            return -1;
        }

        if (chromeMaximized != nativeWin.IsMaximized)
        {
            return -1;
        }

        int score = 30;
        if (chromeWin.Focused && nativeWin.IsForeground)
        {
            score += 50;
        }

        // Comparar en píxeles físicos y también ajustados por escala DPI de Windows
        double scale = nativeWin.Dpi > 0 ? nativeWin.Dpi / 96.0 : 1.0;

        int deltaRaw = Math.Abs(nativeWin.Left - chromeWin.Left)
            + Math.Abs(nativeWin.Top - chromeWin.Top)
            + Math.Abs(nativeWin.Width - chromeWin.Width)
            + Math.Abs(nativeWin.Height - chromeWin.Height);

        int deltaScaled = Math.Abs(nativeWin.Left - (int)Math.Round(chromeWin.Left * scale))
            + Math.Abs(nativeWin.Top - (int)Math.Round(chromeWin.Top * scale))
            + Math.Abs(nativeWin.Width - (int)Math.Round(chromeWin.Width * scale))
            + Math.Abs(nativeWin.Height - (int)Math.Round(chromeWin.Height * scale));

        int bestDelta = Math.Min(deltaRaw, deltaScaled);
        if (bestDelta <= 24)
        {
            score += 65;
        }
        else if (bestDelta <= 64)
        {
            score += 40;
        }
        else if (bestDelta <= 120)
        {
            score += 15;
        }

        return score;
    }
}
