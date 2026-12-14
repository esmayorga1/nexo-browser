import { isAllowedRemoteUrl } from '@shared/url'

export const SESSION_COOKIE_PERSIST_TTL_SECONDS = 14 * 24 * 60 * 60 // 14 días

/**
 * Familias de dominios de autenticación / SSO asociadas a servicios frecuentes
 * (ChatGPT/OpenAI, Notion .com/.so, Google/Gmail/YouTube, Microsoft/Outlook/OneDrive/SharePoint, etc.).
 */
const AUTH_DOMAIN_FAMILIES: ReadonlyArray<readonly string[]> = [
  ['chatgpt.com', 'openai.com', 'auth0.com'],
  ['notion.com', 'notion.so', 'notion.site'],
  ['google.com', 'googleapis.com', 'googleusercontent.com', 'youtube.com'],
  [
    'microsoft.com',
    'microsoftonline.com',
    'live.com',
    'live.net',
    'office.com',
    'office.net',
    'office365.com',
    'outlook.com',
    'sharepoint.com',
    'onedrive.com',
    'msauth.net',
    'msftauth.net'
  ],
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
 * Construye el conjunto de dominios raíz (más sus familias SSO) para utilidades y pruebas.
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
 * cookies efímeras de sesión (`session === true`) en cookies persistentes dentro del
 * mismo almacén nativo cifrado de Chrome, respetando httpOnly, secure, sameSite,
 * partitionKey (CHIPS) y prefijos estrictos __Host- / __Secure-.
 */
export function buildPersistentChromeCookieDetails(
  cookie: chrome.cookies.Cookie,
  expirationDateSeconds: number,
  allowedStoreIds?: ReadonlySet<string>
): chrome.cookies.SetDetails | null {
  if (!cookie.session) return null

  const storeId = cookie.storeId || '0'
  if (allowedStoreIds) {
    if (!allowedStoreIds.has(storeId)) return null
  } else if (storeId !== '0') {
    // Comportamiento seguro por defecto cuando no se suministran tiendas explícitas: evitar Incógnito
    return null
  }

  const rawDomain = cookie.domain?.trim()
  if (!rawDomain) return null

  const cleanHost = rawDomain.replace(/^\.+/, '')
  if (!cleanHost) return null

  const isHostPrefix = cookie.name.startsWith('__Host-')
  const isSecurePrefix = cookie.name.startsWith('__Secure-')
  const isNoRestriction = cookie.sameSite === 'no_restriction'
  // En Chromium, __Host-, __Secure- y SameSite=None (no_restriction) exigen secure=true y https://
  const mustBeSecure = Boolean(cookie.secure) || isHostPrefix || isSecurePrefix || isNoRestriction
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
    storeId
  }

  // RFC 6265bis: cookies hostOnly o con prefijo __Host- NO pueden especificar `domain`
  if (!cookie.hostOnly && !isHostPrefix) {
    details.domain = rawDomain
  }

  if (cookie.sameSite && cookie.sameSite !== 'unspecified') {
    details.sameSite = cookie.sameSite
  }

  if (cookie.partitionKey && cookie.partitionKey.topLevelSite) {
    details.partitionKey = cookie.partitionKey
  }

  return details
}

/**
 * Resuelve los storeId de cookies que pertenecen únicamente a ventanas normales
 * (jamás a ventanas Incógnito) en el perfil actual de Chrome.
 */
export async function resolveNormalCookieStoreIds(): Promise<Set<string>> {
  const normalStores = new Set<string>()
  if (typeof chrome === 'undefined' || !chrome.cookies) {
    return normalStores
  }

  try {
    const [stores, allTabs] = await Promise.all([
      chrome.cookies.getAllCookieStores ? chrome.cookies.getAllCookieStores() : Promise.resolve([]),
      chrome.tabs?.query ? chrome.tabs.query({}) : Promise.resolve([])
    ])

    const incognitoTabIds = new Set<number>()
    for (const tab of allTabs) {
      if (tab.incognito && typeof tab.id === 'number') {
        incognitoTabIds.add(tab.id)
      }
    }

    for (const store of stores) {
      const hasIncognitoTab = store.tabIds.some((id) => incognitoTabIds.has(id))
      if (!hasIncognitoTab) {
        normalStores.add(store.id)
      }
    }
  } catch {
    // Respaldo seguro
  }

  if (normalStores.size === 0) {
    normalStores.add('0')
  }
  return normalStores
}

export async function setPersistentCookieWithFallback(
  cookie: chrome.cookies.Cookie,
  expirationDateSeconds: number,
  allowedStoreIds: ReadonlySet<string>
): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.cookies?.set) {
    return false
  }

  const details = buildPersistentChromeCookieDetails(cookie, expirationDateSeconds, allowedStoreIds)
  if (!details) return false

  try {
    const res = await chrome.cookies.set(details)
    if (res) return true
  } catch {
    // Reintento limpio si Chromium rechazó partitionKey o sameSite específico
  }

  if (details.partitionKey) {
    try {
      const withoutPartition: chrome.cookies.SetDetails = { ...details }
      delete withoutPartition.partitionKey
      const res = await chrome.cookies.set(withoutPartition)
      if (res) return true
    } catch {
      // Continuar
    }
  }

  return false
}

/**
 * Convierte a persistentes TODAS las cookies efímeras (`session: true`) de las tiendas
 * normales (no-incógnito) del perfil actual — cubriendo ChatGPT, Notion (.com/.so),
 * OneDrive/SharePoint, Outlook/Office 365, Gmail y cualquier portal SSO/ADFS corporativo
 * sin almacenar valores fuera del almacén nativo cifrado de Chrome.
 */
export async function persistAllNormalSessionCookies(
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<{ updated: number; failed: number }> {
  if (typeof chrome === 'undefined' || !chrome.cookies?.getAll || !chrome.cookies?.set) {
    return { updated: 0, failed: 0 }
  }

  const normalStores = await resolveNormalCookieStoreIds()
  const expirationDate = nowSeconds + SESSION_COOKIE_PERSIST_TTL_SECONDS
  let updated = 0
  let failed = 0

  for (const storeId of normalStores) {
    const collected = new Map<string, chrome.cookies.Cookie>()

    // 1. Cookies no particionadas de sesión
    try {
      const regular = await chrome.cookies.getAll({ storeId, session: true })
      for (const c of regular) {
        const key = `${c.storeId}|${c.domain}|${c.path}|${c.name}|`
        collected.set(key, c)
      }
    } catch {
      // Continuar
    }

    // 2. Cookies particionadas (CHIPS, Chrome 119+) de sesión
    try {
      const partitioned = await chrome.cookies.getAll({
        storeId,
        session: true,
        partitionKey: {}
      })
      for (const c of partitioned) {
        const pKey = c.partitionKey?.topLevelSite ?? ''
        const key = `${c.storeId}|${c.domain}|${c.path}|${c.name}|${pKey}`
        collected.set(key, c)
      }
    } catch {
      // Versiones anteriores de Chromium pueden no aceptar partitionKey: {}
    }

    for (const cookie of collected.values()) {
      const ok = await setPersistentCookieWithFallback(cookie, expirationDate, normalStores)
      if (ok) {
        updated += 1
      } else {
        failed += 1
      }
    }
  }

  return { updated, failed }
}

export async function countRemainingNormalSessionCookies(): Promise<number> {
  if (typeof chrome === 'undefined' || !chrome.cookies?.getAll) {
    return 0
  }
  const normalStores = await resolveNormalCookieStoreIds()
  const seen = new Set<string>()
  for (const storeId of normalStores) {
    try {
      const regular = await chrome.cookies.getAll({ storeId, session: true })
      for (const c of regular) {
        seen.add(`${c.storeId}|${c.domain}|${c.path}|${c.name}|`)
      }
    } catch {
      // Ignorar
    }
    try {
      const partitioned = await chrome.cookies.getAll({
        storeId,
        session: true,
        partitionKey: {}
      })
      for (const c of partitioned) {
        seen.add(`${c.storeId}|${c.domain}|${c.path}|${c.name}|${c.partitionKey?.topLevelSite ?? ''}`)
      }
    } catch {
      // Ignorar
    }
  }
  return seen.size
}

/**
 * Convierte de inmediato una sola cookie efímera recién creada/actualizada en persistente
 * si pertenece a una tienda de cookies normal (no-incógnito).
 */
export async function persistSingleSessionCookie(
  cookie: chrome.cookies.Cookie,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<boolean> {
  if (!cookie.session) return false
  const normalStores = await resolveNormalCookieStoreIds()
  return setPersistentCookieWithFallback(
    cookie,
    nowSeconds + SESSION_COOKIE_PERSIST_TTL_SECONDS,
    normalStores
  )
}
