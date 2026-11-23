import { readFile, stat } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, resolve } from 'node:path'

const MAX_ICON_BYTES = 262_144
const PREFERRED_ICON_SIZES = ['48', '32', '64', '128', '16'] as const
const SAFE_LOCALE_PATTERN = /^[a-zA-Z0-9_-]{2,20}$/
const MSG_PLACEHOLDER_PATTERN = /__MSG_([a-zA-Z0-9_@]+)__/g

const ICON_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
}

export interface ParsedExtensionManifest {
  name: string
  version: string
  description: string
  manifestVersion: number
  popupPath: string | null
  optionsPath: string | null
  iconDataUrl: string | null
  compatibilityWarnings: string[]
}

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Compara dos cadenas de versión de extensiones de Chrome (ej. "1.2.10" > "1.2.2" o "2.0_1").
 * Devuelve > 0 si a > b, < 0 si a < b, 0 si son equivalentes.
 */
export function compareVersionStrings(a: string, b: string): number {
  const partsA = a.split(/[._-]/).filter((part) => part.length > 0)
  const partsB = b.split(/[._-]/).filter((part) => part.length > 0)
  const maxLen = Math.max(partsA.length, partsB.length)

  for (let i = 0; i < maxLen; i++) {
    const segA = partsA[i] ?? '0'
    const segB = partsB[i] ?? '0'

    const isNumA = /^\d+$/.test(segA)
    const isNumB = /^\d+$/.test(segB)

    if (isNumA && isNumB) {
      const diff = Number.parseInt(segA, 10) - Number.parseInt(segB, 10)
      if (diff !== 0) {
        return diff
      }
    } else {
      const diff = segA.localeCompare(segB, 'en', { numeric: true, sensitivity: 'base' })
      if (diff !== 0) {
        return diff
      }
    }
  }

  return 0
}

/**
 * Normaliza y valida una ruta relativa dentro de la carpeta raíz de la extensión.
 * Impide rutas absolutas, esquemas externos o secuencias de path traversal ("..").
 */
function normalizeSafeExtensionRelativePath(
  rootDir: string,
  rawPath: unknown
): string | null {
  if (typeof rawPath !== 'string') {
    return null
  }

  const trimmed = rawPath.trim()
  if (!trimmed || trimmed.includes('\0') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return null
  }

  const withoutLeadingSlash = trimmed.replace(/^[/\\]+/, '').replace(/\\/g, '/')
  if (!withoutLeadingSlash) {
    return null
  }

  const segments = withoutLeadingSlash.split('/')
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    return null
  }

  const resolvedTarget = resolve(rootDir, withoutLeadingSlash)
  const rel = relative(rootDir, resolvedTarget)

  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    return null
  }

  return withoutLeadingSlash
}

async function loadLocaleMessages(
  rootDir: string,
  locale: string
): Promise<Map<string, string> | null> {
  if (!SAFE_LOCALE_PATTERN.test(locale)) {
    return null
  }

  const messagesPath = resolve(rootDir, '_locales', locale, 'messages.json')
  const rel = relative(rootDir, messagesPath)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    return null
  }

  try {
    const rawText = await readFile(messagesPath, 'utf8')
    const parsed = JSON.parse(stripUtf8Bom(rawText)) as unknown
    if (!isRecord(parsed)) {
      return null
    }

    const map = new Map<string, string>()
    for (const [key, entry] of Object.entries(parsed)) {
      if (isRecord(entry) && typeof entry.message === 'string') {
        map.set(key.toLowerCase(), entry.message)
      }
    }
    return map
  } catch {
    return null
  }
}

async function buildLocaleDictionaries(
  rootDir: string,
  defaultLocale: unknown
): Promise<Map<string, string>[]> {
  const candidates: string[] = ['es']

  if (typeof defaultLocale === 'string') {
    const cleaned = defaultLocale.trim()
    if (SAFE_LOCALE_PATTERN.test(cleaned) && !candidates.includes(cleaned)) {
      candidates.push(cleaned)
    }
  }

  if (!candidates.includes('en')) {
    candidates.push('en')
  }

  const dictionaries: Map<string, string>[] = []
  for (const locale of candidates) {
    const dict = await loadLocaleMessages(rootDir, locale)
    if (dict && dict.size > 0) {
      dictionaries.push(dict)
    }
  }

  return dictionaries
}

function resolveLocalizedString(
  rawValue: string,
  dictionaries: Map<string, string>[]
): string {
  if (!rawValue.includes('__MSG_') || dictionaries.length === 0) {
    return rawValue
  }

  return rawValue.replace(MSG_PLACEHOLDER_PATTERN, (fullMatch, key: string) => {
    const lookupKey = key.toLowerCase()
    for (const dict of dictionaries) {
      const translated = dict.get(lookupKey)
      if (translated !== undefined) {
        return translated
      }
    }
    return fullMatch
  })
}

function collectIconCandidatesFromSource(source: unknown): string[] {
  if (typeof source === 'string') {
    return [source]
  }
  if (!isRecord(source)) {
    return []
  }

  const ordered: string[] = []
  const seenKeys = new Set<string>()

  for (const preferredSize of PREFERRED_ICON_SIZES) {
    const candidate = source[preferredSize]
    if (typeof candidate === 'string') {
      ordered.push(candidate)
      seenKeys.add(preferredSize)
    }
  }

  for (const [key, value] of Object.entries(source)) {
    if (!seenKeys.has(key) && typeof value === 'string') {
      ordered.push(value)
    }
  }

  return ordered
}

async function readBestIconDataUrl(
  rootDir: string,
  manifest: Record<string, unknown>
): Promise<string | null> {
  const actionObj = isRecord(manifest.action) ? manifest.action : null
  const browserActionObj = isRecord(manifest.browser_action) ? manifest.browser_action : null

  const rawCandidates = [
    ...collectIconCandidatesFromSource(actionObj?.default_icon),
    ...collectIconCandidatesFromSource(browserActionObj?.default_icon),
    ...collectIconCandidatesFromSource(manifest.icons)
  ]

  const tried = new Set<string>()

  for (const rawPath of rawCandidates) {
    const safeRelPath = normalizeSafeExtensionRelativePath(rootDir, rawPath)
    if (!safeRelPath || tried.has(safeRelPath)) {
      continue
    }
    tried.add(safeRelPath)

    const mime = ICON_MIME_BY_EXT[extname(safeRelPath).toLowerCase()]
    if (!mime) {
      continue
    }

    const fullPath = resolve(rootDir, safeRelPath)
    try {
      const info = await stat(fullPath)
      if (!info.isFile() || info.size <= 0 || info.size > MAX_ICON_BYTES) {
        continue
      }
      const bytes = await readFile(fullPath)
      return `data:${mime};base64,${bytes.toString('base64')}`
    } catch {
      // Continuar buscando el siguiente icono disponible
    }
  }

  return null
}

function extractCompatibilityWarnings(
  manifestVersion: number,
  manifest: Record<string, unknown>
): string[] {
  const warnings: string[] = []

  if (manifestVersion === 2) {
    warnings.push('Usa Manifest V2 (soporte limitado en versiones modernas de Chromium).')
  }

  const allPermissions = new Set<string>()
  for (const field of ['permissions', 'optional_permissions'] as const) {
    const rawList = manifest[field]
    if (Array.isArray(rawList)) {
      for (const entry of rawList) {
        if (typeof entry === 'string') {
          allPermissions.add(entry)
        }
      }
    }
  }

  if (allPermissions.has('identity')) {
    warnings.push(
      'Usa inicio de sesión nativo de Google (chrome.identity), que tiene soporte limitado en Electron.'
    )
  }

  if (allPermissions.has('sidePanel')) {
    warnings.push('Declara panel lateral de Chrome (chrome.sidePanel), que puede no estar disponible.')
  }

  if (allPermissions.has('nativeMessaging')) {
    warnings.push(
      'Requiere mensajería nativa del sistema (nativeMessaging), no soportada por defecto.'
    )
  }

  if (allPermissions.has('offscreen')) {
    warnings.push('Usa documentos offscreen de Chrome, cuyo soporte puede variar en Electron.')
  }

  return warnings
}

/**
 * Lee y valida el manifest.json de una extensión unpacked, resolviendo mensajes localizados,
 * rutas seguras de popup/opciones, icono embebido y advertencias honestas de compatibilidad.
 */
export async function readExtensionManifest(
  extensionDir: string
): Promise<ParsedExtensionManifest | null> {
  const rootDir = resolve(extensionDir)
  const manifestPath = join(rootDir, 'manifest.json')

  let parsed: unknown
  try {
    const rawContent = await readFile(manifestPath, 'utf8')
    parsed = JSON.parse(stripUtf8Bom(rawContent)) as unknown
  } catch {
    return null
  }

  if (!isRecord(parsed)) {
    return null
  }

  const manifestVersion = parsed.manifest_version
  if (manifestVersion !== 2 && manifestVersion !== 3) {
    return null
  }

  if (typeof parsed.name !== 'string' || typeof parsed.version !== 'string') {
    return null
  }

  const version = parsed.version.trim()
  if (version.length === 0) {
    return null
  }

  const dictionaries = await buildLocaleDictionaries(rootDir, parsed.default_locale)

  const resolvedName = resolveLocalizedString(parsed.name, dictionaries).trim()
  if (resolvedName.length === 0) {
    return null
  }

  const rawDescription = typeof parsed.description === 'string' ? parsed.description : ''
  const resolvedDescription = resolveLocalizedString(rawDescription, dictionaries).trim()

  const actionObj = isRecord(parsed.action) ? parsed.action : null
  const browserActionObj = isRecord(parsed.browser_action) ? parsed.browser_action : null
  const optionsUiObj = isRecord(parsed.options_ui) ? parsed.options_ui : null

  const popupPath = normalizeSafeExtensionRelativePath(
    rootDir,
    actionObj?.default_popup ?? browserActionObj?.default_popup
  )

  const optionsPath = normalizeSafeExtensionRelativePath(
    rootDir,
    optionsUiObj?.page ?? parsed.options_page
  )

  const iconDataUrl = await readBestIconDataUrl(rootDir, parsed)
  const compatibilityWarnings = extractCompatibilityWarnings(manifestVersion, parsed)

  return {
    name: resolvedName,
    version,
    description: resolvedDescription,
    manifestVersion,
    popupPath,
    optionsPath,
    iconDataUrl,
    compatibilityWarnings
  }
}
