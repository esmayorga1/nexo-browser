import { isAllowedRemoteUrl } from '@shared/url'

export const SESSION_COOKIE_PERSIST_TTL_SECONDS = 14 * 24 * 60 * 60 // 14 días

/**
 * Familias de dominios de autenticación / SSO asociadas a servicios frecuentes
 * (ChatGPT/OpenAI, Notion, Google/Gmail, Microsoft/Outlook/Office 365, etc.).
 * Permite conservar cookies de sesión emitidas por sus subdominios de inicio de sesión
 * dentro del almacén nativo cifrado de cookies de Chrome para el mismo perfil.
 */
const AUTH_DOMAIN_FAMILIES: ReadonlyArray<readonly string[]> = [
  ['chatgpt.com', 'openai.com', 'auth0.com'],
  ['notion.so', 'notion.site'],
  ['google.com', 'googleapis.com', 'googleusercontent.com', 'youtube.com'],
  ['microsoft.com', 'microsoftonline.com', 'live.com', 'office.com', 'office365.com', 'outlook.com'],
  ['proton.me', 'protonmail.com'],
  ['yahoo.com', 'ymail.com'],
  ['icloud.com', 'apple.com'],
  ['zoho.com', 'zoho.eu'],
  ['github.com', 'githubusercontent.com'],
  ['atlassian.com', 'atlassian.net'],
  ['slack.com'],
  ['discord.com'],
  ['okta.com']
]

/**
 * Extrae el dominio registrable aproximado (eTLD+1 o eTLD+2 para ccTLDs como .gov.co / .com.co).
 */
export function extractRegistrableDomain(hostname: string): string {
  const clean = hostname.trim().toLowerCase().replace(/^\.+|\.+$/g, '')
  if (!clean) return ''
  const parts = clean.split('.').filter(Boolean)
  if (parts.length <= 2) return clean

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
 * Construye el conjunto de dominios raíz (más sus familias SSO) cuyas cookies de sesión
 * efímeras (`session: true`) se convertirán a persistentes dentro del mismo perfil de Chrome.
 */
export function collectSessionKeeperDomains(urls: readonly string[]): Set<string> {
  const domains = new Set<string>()

  for (const rawUrl of urls) {
    if (!isAllowedRemoteUrl(rawUrl)) continue
    try {
      const parsed = new URL(rawUrl)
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
      // Omitir URLs inválidas
    }
  }

  return domains
}

export function doesChromeCookieMatchDomains(
  cookieDomain: string | undefined,
  targetDomains: ReadonlySet<string>
): boolean {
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

/**
 * Construye de forma segura el payload para chrome.cookies.set convirtiendo únicamente
 * cookies efímeras de sesión (`session === true`) del perfil normal (`storeId === '0'`)
 * en cookies persistentes, respetando httpOnly, secure, sameSite, partitionKey y prefijos __Host- / __Secure-.
 */
export function buildPersistentChromeCookieDetails(
  cookie: chrome.cookies.Cookie,
  expirationDateSeconds: number
): chrome.cookies.SetDetails | null {
  // Nunca tocar cookies ya persistentes ni ventanas Incógnito
  if (!cookie.session) return null
  if (cookie.storeId && cookie.storeId !== '0') return null

  const rawDomain = cookie.domain?.trim()
  if (!rawDomain) return null

  const cleanHost = rawDomain.replace(/^\.+/, '')
  if (!cleanHost) return null

  const isHostPrefix = cookie.name.startsWith('__Host-')
  const isSecurePrefix = cookie.name.startsWith('__Secure-')
  const mustBeSecure = Boolean(cookie.secure) || isHostPrefix || isSecurePrefix
  const protocol = mustBeSecure ? 'https:' : 'http:'
  const cookiePath = isHostPrefix
    ? '/'
    : cookie.path && cookie.path.startsWith('/')
      ? cookie.path
      : '/'

  const details: chrome.cookies.SetDetails = {
    url: `${protocol}//${cleanHost}${cookiePath}`,
    name: cookie.name,
    value: cookie.value,
    path: cookiePath,
    secure: mustBeSecure,
    httpOnly: Boolean(cookie.httpOnly),
    expirationDate: expirationDateSeconds,
    storeId: cookie.storeId || '0'
  }

  // RFC 6265bis: cookies hostOnly o con prefijo __Host- NO pueden especificar `domain`
  if (!cookie.hostOnly && !isHostPrefix) {
    details.domain = rawDomain
  }

  if (cookie.sameSite && cookie.sameSite !== 'unspecified') {
    details.sameSite = cookie.sameSite
  }

  if (cookie.partitionKey) {
    details.partitionKey = cookie.partitionKey
  }

  return details
}

/**
 * Convierte a persistentes las cookies efímeras (`session: true`) de los dominios abiertos
 * o fijados en Favoritos dentro del perfil actual de Chrome (tienda normal `storeId: '0'`).
 * No almacena ni exporta valores de cookies fuera del almacén nativo de Chrome.
 */
export async function persistSessionCookiesForUrls(
  urls: readonly string[],
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<number> {
  if (typeof chrome === 'undefined' || !chrome.cookies?.getAll || !chrome.cookies?.set) {
    return 0
  }

  const targetDomains = collectSessionKeeperDomains(urls)
  if (targetDomains.size === 0) {
    return 0
  }

  let updatedCount = 0
  try {
    const sessionCookies = await chrome.cookies.getAll({
      storeId: '0',
      session: true
    })
    const expirationDate = nowSeconds + SESSION_COOKIE_PERSIST_TTL_SECONDS

    for (const cookie of sessionCookies) {
      if (!cookie.session) continue
      if (!doesChromeCookieMatchDomains(cookie.domain, targetDomains)) continue
      const details = buildPersistentChromeCookieDetails(cookie, expirationDate)
      if (!details) continue
      try {
        const res = await chrome.cookies.set(details)
        if (res) updatedCount += 1
      } catch {
        // Ignorar cookies individuales con restricciones especiales del navegador
      }
    }
  } catch {
    // No interrumpir el Service Worker ante errores transitorios de Chrome
  }

  return updatedCount
}
