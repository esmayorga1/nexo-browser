const DEFAULT_CHROME_MAJOR = '134'

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function buildCleanChromeUserAgentFallback(chromeVersion?: string): string {
  const major = chromeVersion?.split('.')[0]?.trim() || DEFAULT_CHROME_MAJOR
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`
}

/**
 * Normaliza el User-Agent de Electron/Chromium para compatibilidad estándar con sitios web y OAuth:
 * - Elimina tokens de entorno embebido ("Electron/...") y nombres de aplicación ("nexo-browser/...", "Nexo/...", etc.).
 * - Aplica reducción estándar de versión de Chromium ("Chrome/X.Y.Z.W" -> "Chrome/X.0.0.0").
 */
export function sanitizeBrowserUserAgent(
  rawUserAgent: string,
  extraAppNames: readonly string[] = []
): string {
  let cleaned = rawUserAgent
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*nexo-browser\/[^\s]+/gi, '')
    .replace(/\s*Nexo\/[^\s]+/gi, '')

  for (const appName of extraAppNames) {
    const trimmed = appName.trim()
    if (trimmed.length === 0) {
      continue
    }
    const tokenPattern = new RegExp(`\\s*${escapeRegExp(trimmed)}\\/[^\\s]+`, 'gi')
    cleaned = cleaned.replace(tokenPattern, '')
  }

  cleaned = cleaned
    .replace(/Chrome\/(\d+)\.\d+\.\d+\.\d+/g, 'Chrome/$1.0.0.0')
    .replace(/\s{2,}/g, ' ')
    .trim()

  if (cleaned.length === 0) {
    return buildCleanChromeUserAgentFallback(process.versions.chrome)
  }

  return cleaned
}
