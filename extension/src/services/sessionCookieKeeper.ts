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
    'cloud.microsoft',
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
 * Cookies efímeras de handshake OAuth/OIDC, CSRF, anti-bot (Cloudflare/Akamai) o
 * cierre de sesión que JAMÁS deben extenderse a 14 días porque congelarían estados
 * caducados y romperían la validación de sesión al reiniciar Chrome.
 */
const EPHEMERAL_HANDSHAKE_COOKIE_PATTERNS: readonly RegExp[] = [
  /^(__host-|__secure-)?(next-auth|authjs)\.(csrf-token|callback-url|pkce|state|nonce)/i,
  /^(esctx|esctx-|buid|fpc|stsservicecookie|wlidperf|ccstate|canary|x-ms-cpim-|openidconnect\.|msal\.|flowtoken|ch_)/i,
  /(^|[._-])(csrf|xsrf|nonce|pkce|code[_-]?verifier|oauth[_-]?state|auth[_-]?state|callback[_-]?url|login[_-]?state|logout|signout)([._-]|$)/i,
  /^(__cf_bm|cf_clearance|_cfuvid|ak_bmsc|bm_sz|notion_check_cookie_consent)$/i
]

/**
 * Determina si una cookie de sesión debe convertirse en persistente.
 * Excluye cookies vacías, cookies de handshake OAuth/CSRF/WAF y cookies particionadas
 * de terceros (`hasCrossSiteAncestor: true`) para no corromper flujos SSO/FedCM.
 */
export function shouldPersistSessionCookie(cookie: chrome.cookies.Cookie): boolean {
  if (!cookie.session) return false
  const name = cookie.name?.trim()
  if (!name) return false
  if (!cookie.value || cookie.value.trim().length === 0) return false
  if (cookie.partitionKey?.hasCrossSiteAncestor) return false

  for (const pattern of EPHEMERAL_HANDSHAKE_COOKIE_PATTERNS) {
    if (pattern.test(name)) {
      return false
    }
  }

  return true
}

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
 * cookies de sesión elegibles (`session === true`) en cookies persistentes dentro del
 * mismo almacén nativo cifrado de Chrome, respetando httpOnly, secure, sameSite,
 * partitionKey (CHIPS) y prefijos estrictos __Host- / __Secure-.
 */
export function buildPersistentChromeCookieDetails(
  cookie: chrome.cookies.Cookie,
  expirationDateSeconds: number,
  allowedStoreIds?: ReadonlySet<string>
): chrome.cookies.SetDetails | null {
  if (!shouldPersistSessionCookie(cookie)) return null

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

/**
 * Persiste una cookie de sesión verificando PRIMERO su estado vivo actual con `chrome.cookies.get`
 * para no resucitar jamás cookies borradas ni sobrescribir tokens recién rotados durante OAuth/SSO.
 * Tampoco duplica nunca cookies particionadas (CHIPS) sin su `partitionKey`.
 */
export async function setPersistentCookieWithFallback(
  cookie: chrome.cookies.Cookie,
  expirationDateSeconds: number,
  allowedStoreIds: ReadonlySet<string>
): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.cookies?.set) {
    return false
  }

  const initialDetails = buildPersistentChromeCookieDetails(
    cookie,
    expirationDateSeconds,
    allowedStoreIds
  )
  if (!initialDetails) return false

  let effectiveDetails = initialDetails

  if (chrome.cookies.get) {
    try {
      const live = await chrome.cookies.get({
        url: initialDetails.url,
        name: cookie.name,
        storeId: initialDetails.storeId,
        ...(initialDetails.partitionKey ? { partitionKey: initialDetails.partitionKey } : {})
      })
      // Si la cookie fue eliminada o el sitio ya la convirtió en persistente, no tocarla jamás
      if (!live || !live.session) {
        return false
      }
      const refreshedDetails = buildPersistentChromeCookieDetails(
        live,
        expirationDateSeconds,
        allowedStoreIds
      )
      if (!refreshedDetails) {
        return false
      }
      effectiveDetails = refreshedDetails
    } catch {
      // Si get() falla por formato especial de partición, continuar con cautela solo si no está particionada
      if (initialDetails.partitionKey) {
        return false
      }
    }
  }

  try {
    const res = await chrome.cookies.set(effectiveDetails)
    return Boolean(res)
  } catch {
    return false
  }
}

/**
 * Convierte a persistentes las cookies de sesión elegibles (`session: true`) de las tiendas
 * normales (no-incógnito) del perfil actual — cubriendo ChatGPT, Notion (.com/.so),
 * OneDrive/SharePoint, Outlook/Office 365 (`cloud.microsoft`), Gmail y cualquier portal SSO
 * sin almacenar valores fuera del almacén nativo cifrado de Chrome y sin contaminar cookies
 * efímeras de handshake OAuth/CSRF.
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
        if (!shouldPersistSessionCookie(c)) continue
        const key = `${c.storeId}|${c.domain}|${c.path}|${c.name}|`
        collected.set(key, c)
      }
    } catch {
      // Continuar
    }

    // 2. Cookies particionadas first-party (CHIPS, Chrome 119+) de sesión
    try {
      const partitioned = await chrome.cookies.getAll({
        storeId,
        session: true,
        partitionKey: {}
      })
      for (const c of partitioned) {
        if (!shouldPersistSessionCookie(c)) continue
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
        if (!shouldPersistSessionCookie(c)) continue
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
        if (!shouldPersistSessionCookie(c)) continue
        seen.add(`${c.storeId}|${c.domain}|${c.path}|${c.name}|${c.partitionKey?.topLevelSite ?? ''}`)
      }
    } catch {
      // Ignorar
    }
  }
  return seen.size
}

/**
 * Convierte de forma segura una sola cookie de sesión elegible en persistente
 * si pertenece a una tienda de cookies normal (no-incógnito) y sigue viva en Chrome.
 */
export async function persistSingleSessionCookie(
  cookie: chrome.cookies.Cookie,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<boolean> {
  if (!shouldPersistSessionCookie(cookie)) return false
  const normalStores = await resolveNormalCookieStoreIds()
  return setPersistentCookieWithFallback(
    cookie,
    nowSeconds + SESSION_COOKIE_PERSIST_TTL_SECONDS,
    normalStores
  )
}
