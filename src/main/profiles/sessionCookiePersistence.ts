import type { Cookie, CookiesSetDetails, Session } from 'electron'

const DEFAULT_PERSISTED_SESSION_COOKIE_TTL_SECONDS = 14 * 24 * 60 * 60 // 14 días

/**
 * Familias de dominios de autenticación asociadas a proveedores de correo y productividad comunes.
 * Permite preservar cookies de sesión emitidas por los subdominios de inicio de sesión SSO
 * (p. ej. accounts.google.com para Gmail o login.microsoftonline.com para Outlook/Office 365).
 */
const AUTH_DOMAIN_FAMILIES: ReadonlyArray<readonly string[]> = [
  ['chatgpt.com', 'openai.com', 'auth0.com'],
  ['google.com', 'googleapis.com', 'googleusercontent.com'],
  ['microsoft.com', 'microsoftonline.com', 'live.com', 'office.com', 'office365.com', 'outlook.com', 'sharepoint.com', 'onedrive.com'],
  ['proton.me', 'protonmail.com'],
  ['yahoo.com', 'ymail.com'],
  ['icloud.com', 'apple.com'],
  ['zoho.com', 'zoho.eu'],
  ['notion.com', 'notion.so', 'notion.site']
]

/**
 * Extrae el dominio registrable aproximado (eTLD+1 o eTLD+2 para ccTLDs compuestos como .gov.co / .com.co)
 * de un hostname válido.
 */
export function extractRegistrableDomain(hostname: string): string {
  const clean = hostname.trim().toLowerCase().replace(/^\.+|\.+$/g, '')
  if (!clean) return ''
  const parts = clean.split('.').filter(Boolean)
  if (parts.length <= 2) return clean

  // Soportar ccTLDs compuestos frecuentes en Latinoamérica y Europa (.gov.co, .com.co, .edu.co, .co.uk, etc.)
  const secondLevel = parts[parts.length - 2]
  const topLevel = parts[parts.length - 1]
  const isCompoundTld =
    topLevel.length === 2 &&
    ['gov', 'gob', 'com', 'org', 'net', 'edu', 'mil', 'co', 'ac'].includes(secondLevel)

  if (isCompoundTld && parts.length >= 3) {
    return parts.slice(-3).join('.')
  }
  return parts.slice(-2).join('.')
}

/**
 * Construye el conjunto de dominios raíz cuyas cookies de sesión deben preservarse al cerrar
 * para mantener iniciadas las sesiones de las páginas fijadas en Favoritos (correo, apps diarias).
 */
export function collectFavoriteAuthDomains(favoriteUrls: readonly string[]): Set<string> {
  const domains = new Set<string>()

  for (const rawUrl of favoriteUrls) {
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue
      const root = extractRegistrableDomain(parsed.hostname)
      if (!root) continue
      domains.add(root)

      for (const family of AUTH_DOMAIN_FAMILIES) {
        if (family.some((member) => root === member || root.endsWith(`.${member}`))) {
          for (const member of family) {
            domains.add(member)
          }
        }
      }
    } catch {
      // Omitir URLs malformadas
    }
  }

  return domains
}

export function doesCookieMatchDomains(cookieDomain: string | undefined, targetDomains: ReadonlySet<string>): boolean {
  if (!cookieDomain || targetDomains.size === 0) return false
  const normalized = cookieDomain.trim().toLowerCase().replace(/^\.+/, '')
  if (!normalized) return false
  for (const domain of targetDomains) {
    if (normalized === domain || normalized.endsWith(`.${domain}`)) {
      return true
    }
  }
  return false
}

export function buildPersistentCookieDetails(
  cookie: Cookie,
  expirationDateSeconds: number
): CookiesSetDetails | null {
  const rawDomain = cookie.domain?.trim()
  if (!rawDomain) return null

  const cleanHost = rawDomain.replace(/^\.+/, '')
  if (!cleanHost) return null

  const protocol = cookie.secure ? 'https:' : 'http:'
  const cookiePath = cookie.path && cookie.path.startsWith('/') ? cookie.path : '/'
  const url = `${protocol}//${cleanHost}${cookiePath}`

  const details: CookiesSetDetails = {
    url,
    name: cookie.name,
    value: cookie.value,
    path: cookiePath,
    secure: Boolean(cookie.secure),
    httpOnly: Boolean(cookie.httpOnly),
    expirationDate: expirationDateSeconds
  }

  // Preservar domain solo para cookies de subdominio (nunca en cookies __Host- ni hostOnly)
  if (!cookie.hostOnly && !cookie.name.startsWith('__Host-')) {
    details.domain = rawDomain
  }

  if (cookie.sameSite && cookie.sameSite !== 'unspecified') {
    details.sameSite = cookie.sameSite
  }

  return details
}

/**
 * Convierte de forma segura las cookies de sesión (`session: true`) pertenecientes a los
 * sitios de Favoritos (p. ej. correo electrónico) en cookies persistentes antes de cerrar Electron,
 * y fuerza el volcado a disco de cookies y almacenamiento local (localStorage / IndexedDB).
 */
export async function persistSessionForCleanShutdown(
  targetSession: Session,
  favoriteUrls: readonly string[],
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<{ persistedSessionCookies: number }> {
  let persistedSessionCookies = 0

  try {
    targetSession.flushStorageData()
  } catch {
    // No bloquear el cierre si el almacenamiento ya fue liberado
  }

  const targetDomains = collectFavoriteAuthDomains(favoriteUrls)
  if (targetDomains.size > 0) {
    try {
      const allCookies = await targetSession.cookies.get({})
      const expirationDate = nowSeconds + DEFAULT_PERSISTED_SESSION_COOKIE_TTL_SECONDS

      for (const cookie of allCookies) {
        if (!cookie.session) continue
        if (!doesCookieMatchDomains(cookie.domain, targetDomains)) continue
        const details = buildPersistentCookieDetails(cookie, expirationDate)
        if (!details) continue
        try {
          await targetSession.cookies.set(details)
          persistedSessionCookies += 1
        } catch {
          // Algunas cookies con prefijo __Host- o restricciones específicas pueden rechazarse; continuar
        }
      }
    } catch {
      // No interrumpir el apagado ante errores de lectura de cookies
    }
  }

  try {
    await targetSession.cookies.flushStore()
  } catch {
    // Ignorar errores transitorios en el apagado
  }

  return { persistedSessionCookies }
}
