import {
  ALLOWED_INTERNAL_URLS,
  ALLOWED_REMOTE_PROTOCOLS,
  BLOCKED_SCHEMES,
  DEFAULT_SEARCH_ENGINE_URL,
  INTERNAL_NEWTAB_URL
} from './constants'

export type OmniboxResolution =
  | { ok: true; url: string; kind: 'internal' | 'url' | 'search' }
  | { ok: false; reason: string }

export type UrlSecurityLevel = 'internal' | 'secure' | 'insecure'

const LOCALHOST_PATTERN = /^localhost(:\d{1,5})?(\/.*)?$/i
const IPV4_PATTERN =
  /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(:\d{1,5})?(\/.*)?$/
const DOMAIN_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?::\d{1,5})?(?:\/.*)?$/i
const EXPLICIT_SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):/i

export function isInternalUrl(rawUrl: string): boolean {
  return ALLOWED_INTERNAL_URLS.has(rawUrl.trim().toLowerCase())
}

export function isAllowedRemoteUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return ALLOWED_REMOTE_PROTOCOLS.has(parsed.protocol)
  } catch {
    return false
  }
}

export function isSafeNavigationTarget(rawUrl: string): boolean {
  return isInternalUrl(rawUrl) || isAllowedRemoteUrl(rawUrl)
}

export function resolveOmniboxInput(
  rawInput: string,
  searchEngineBaseUrl: string = DEFAULT_SEARCH_ENGINE_URL
): OmniboxResolution {
  const trimmed = rawInput.trim()

  if (!trimmed) {
    return { ok: true, url: INTERNAL_NEWTAB_URL, kind: 'internal' }
  }

  const lower = trimmed.toLowerCase()
  if (ALLOWED_INTERNAL_URLS.has(lower)) {
    return { ok: true, url: lower, kind: 'internal' }
  }

  // Detectar localhost o IPv4 con puerto antes de evaluar esquemas explícitos
  // (ej. "localhost:3000" no debe confundirse con un protocolo "localhost:")
  if (!/\s/.test(trimmed) && (LOCALHOST_PATTERN.test(trimmed) || IPV4_PATTERN.test(trimmed))) {
    const candidate = `http://${trimmed}`
    if (isAllowedRemoteUrl(candidate)) {
      return { ok: true, url: candidate, kind: 'url' }
    }
  }

  const schemeMatch = EXPLICIT_SCHEME_PATTERN.exec(trimmed)
  if (schemeMatch) {
    const scheme = `${schemeMatch[1].toLowerCase()}:`

    if (ALLOWED_REMOTE_PROTOCOLS.has(scheme)) {
      if (isAllowedRemoteUrl(trimmed)) {
        return { ok: true, url: new URL(trimmed).toString(), kind: 'url' }
      }
      return { ok: false, reason: 'La URL introducida no tiene un formato válido.' }
    }

    if (BLOCKED_SCHEMES.has(scheme) || scheme === 'nexo:') {
      return {
        ok: false,
        reason: `El protocolo "${scheme}" está bloqueado por seguridad.`
      }
    }

    // Otros esquemas explícitos (ej. ftp:, mailto:, custom:) bloqueados en navegación directa
    return {
      ok: false,
      reason: `El protocolo "${scheme}" no está permitido para navegación directa.`
    }
  }

  // Dominio sin esquema explícito (ej. "github.com/electron" o "wikipedia.org")
  if (!/\s/.test(trimmed) && DOMAIN_PATTERN.test(trimmed)) {
    const candidate = `https://${trimmed}`
    if (isAllowedRemoteUrl(candidate)) {
      return { ok: true, url: new URL(candidate).toString(), kind: 'url' }
    }
  }

  // Consulta de búsqueda en el motor configurado
  const searchUrl = `${searchEngineBaseUrl}${encodeURIComponent(trimmed)}`
  return { ok: true, url: searchUrl, kind: 'search' }
}

export function formatAddressBarUrl(rawUrl: string): string {
  if (!rawUrl || isInternalUrl(rawUrl)) {
    return ''
  }
  return rawUrl
}

export function getUrlSecurityLevel(rawUrl: string): UrlSecurityLevel {
  if (!rawUrl || isInternalUrl(rawUrl)) {
    return 'internal'
  }
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'https:' ? 'secure' : 'insecure'
  } catch {
    return 'insecure'
  }
}
