import { describe, expect, it, vi } from 'vitest'
import type { Cookie, CookiesSetDetails, Session } from 'electron'
import {
  doesTabUrlMatchFavorite,
  filterFavoritesForWorkspace,
  normalizeFavoriteUrl,
  reorderFavoriteList,
  resolveFavoriteTabMatches,
  type FavoriteShortcut
} from '../../src/shared/favorites'
import {
  buildPersistentCookieDetails,
  collectFavoriteAuthDomains,
  doesCookieMatchDomains,
  extractRegistrableDomain,
  persistSessionForCleanShutdown
} from '../../src/main/profiles/sessionCookiePersistence'
import {
  exportDesktopProfileToPortableBackup,
  importPortableBackupToDesktopProfile
} from '../../src/main/persistence/fullBackupBridge'
import {
  buildActiveSessionBackup,
  importFullExtensionBackupFromJson,
  normalizeBackupTabUrl
} from '../../extension/src/services/fullBackup'
import {
  buildPersistentChromeCookieDetails,
  collectSessionKeeperDomains,
  doesChromeCookieMatchDomains,
  shouldPersistSessionCookie
} from '../../extension/src/services/sessionCookieKeeper'
import { createDefaultToolsLibrary } from '../../extension/src/services/toolsLibrary'
import {
  createDefaultPersistedState,
  isSensitiveSessionUrl,
  isTabEligibleForDiscard
} from '../../extension/src/services/workspacesAndCollections'
import type { LiveChromeTab } from '../../extension/src/types/extension'

describe('Favoritos 3×3 estilo Arc (compartido Desktop y Extensión)', () => {
  it('normaliza URLs válidas y rechaza esquemas inseguros', () => {
    expect(normalizeFavoriteUrl('mail.google.com')).toBe('https://mail.google.com/')
    expect(normalizeFavoriteUrl('https://outlook.office.com/mail/')).toBe(
      'https://outlook.office.com/mail/'
    )
    expect(normalizeFavoriteUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeFavoriteUrl('file:///C:/Windows/win.ini')).toBeNull()
    expect(normalizeFavoriteUrl('   ')).toBeNull()
  })

  it('empareja pestañas abiertas con su favorito estilo Arc sin abrir duplicados', () => {
    expect(
      doesTabUrlMatchFavorite(
        'https://mail.google.com/mail/u/0/#inbox',
        'https://mail.google.com/mail/u/0/'
      )
    ).toBe(true)
    expect(
      doesTabUrlMatchFavorite(
        'https://outlook.office.com/mail/inbox/id/123',
        'https://outlook.office.com/'
      )
    ).toBe(true)
    expect(
      doesTabUrlMatchFavorite('https://calendar.google.com/', 'https://mail.google.com/')
    ).toBe(false)
  })

  it('reordena tarjetas de la cuadrícula 3×3 antes y después de una posición', () => {
    const items: FavoriteShortcut[] = [
      { id: 'f1', title: 'Correo', url: 'https://mail.google.com/', favicon: null },
      { id: 'f2', title: 'Calendario', url: 'https://calendar.google.com/', favicon: null },
      { id: 'f3', title: 'Notion', url: 'https://www.notion.so/', favicon: null }
    ]

    const movedBefore = reorderFavoriteList(items, 'f3', 'f1', 'before')
    expect(movedBefore.map((f) => f.id)).toEqual(['f3', 'f1', 'f2'])

    const movedAfter = reorderFavoriteList(movedBefore, 'f3', 'f2', 'after')
    expect(movedAfter.map((f) => f.id)).toEqual(['f1', 'f2', 'f3'])
  })

  it('asocia cada favorito con su pestaña principal (priorizando fijada) y deja visibles pestañas secundarias', () => {
    const favorites: FavoriteShortcut[] = [
      { id: 'fav-mail', title: 'Correo', url: 'https://outlook.office.com/mail/', favicon: null }
    ]
    const tabs = [
      { id: 1, url: 'https://outlook.office.com/mail/compose', pinned: false, active: false },
      { id: 2, url: 'https://outlook.office.com/mail/inbox', pinned: true, active: true },
      { id: 3, url: 'https://github.com/', pinned: false, active: false }
    ]

    const { tabByFavoriteId, ownedTabIds } = resolveFavoriteTabMatches(favorites, tabs)
    expect(tabByFavoriteId.get('fav-mail')?.id).toBe(2)
    expect(ownedTabIds.has(2)).toBe(true)
    expect(ownedTabIds.has(1)).toBe(false)
    expect(ownedTabIds.has(3)).toBe(false)
  })

  it('aísla los Favoritos 3×3 por espacio de trabajo y conserva retrocompatibilidad con General', () => {
    const all: FavoriteShortcut[] = [
      { id: 'legacy', title: 'Correo General', url: 'https://mail.google.com/', favicon: null },
      {
        id: 'ota-1',
        title: 'Portal OTA',
        url: 'https://emergencia.igac.gov.co/',
        favicon: null,
        workspaceId: 'ws-ota'
      }
    ]

    expect(filterFavoritesForWorkspace(all, 'workspace-general').map((f) => f.id)).toEqual([
      'legacy'
    ])
    expect(filterFavoritesForWorkspace(all, 'ws-ota').map((f) => f.id)).toEqual(['ota-1'])
  })

  it('mantiene vinculada la pestaña de una ficha 3×3 aunque redirija a login SSO o alias de correo', () => {
    expect(
      doesTabUrlMatchFavorite('https://mail.google.com/mail/u/0/#inbox', 'https://gmail.com/')
    ).toBe(true)
    expect(
      doesTabUrlMatchFavorite(
        'https://outlook.cloud.microsoft/mail/',
        'https://outlook.office.com/mail/'
      )
    ).toBe(true)

    const favorites: FavoriteShortcut[] = [
      { id: 'fav-mail', title: 'Correo', url: 'https://outlook.office.com/mail/', favicon: null }
    ]
    const tabsAfterSsoRedirect = [
      {
        id: 42,
        url: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
        pinned: true,
        active: true
      }
    ]

    const { tabByFavoriteId, ownedTabIds } = resolveFavoriteTabMatches(
      favorites,
      tabsAfterSsoRedirect,
      { 'fav-mail': 42 }
    )
    expect(tabByFavoriteId.get('fav-mail')?.id).toBe(42)
    expect(ownedTabIds.has(42)).toBe(true)
  })
})

describe('Persistencia segura de sesiones de correo al cerrar Nexo Desktop', () => {
  it('detecta dominios registrables incluyendo ccTLDs compuestos y familias SSO de correo', () => {
    expect(extractRegistrableDomain('mail.google.com')).toBe('google.com')
    expect(extractRegistrableDomain('correo.igac.gov.co')).toBe('igac.gov.co')
    expect(extractRegistrableDomain('outlook.office.com')).toBe('office.com')

    const domains = collectFavoriteAuthDomains([
      'https://outlook.office.com/mail/',
      'https://correo.igac.gov.co/'
    ])
    expect(domains.has('office.com')).toBe(true)
    expect(domains.has('microsoftonline.com')).toBe(true)
    expect(domains.has('outlook.com')).toBe(true)
    expect(domains.has('igac.gov.co')).toBe(true)

    expect(doesCookieMatchDomains('.login.microsoftonline.com', domains)).toBe(true)
    expect(doesCookieMatchDomains('correo.igac.gov.co', domains)).toBe(true)
    expect(doesCookieMatchDomains('.banco-externo.com', domains)).toBe(false)
  })

  it('construye cookies persistentes respetando __Host-, httpOnly, secure y sameSite', () => {
    const hostCookie: Cookie = {
      name: '__Host-Session',
      value: 'abc123',
      domain: 'mail.google.com',
      hostOnly: true,
      path: '/',
      secure: true,
      httpOnly: true,
      session: true,
      sameSite: 'lax'
    }
    const details = buildPersistentCookieDetails(hostCookie, 2_000_000)
    expect(details).toEqual({
      url: 'https://mail.google.com/',
      name: '__Host-Session',
      value: 'abc123',
      path: '/',
      secure: true,
      httpOnly: true,
      expirationDate: 2_000_000,
      sameSite: 'lax'
    })
    expect(details?.domain).toBeUndefined()
  })

  it('persiste únicamente cookies de sesión de dominios de Favoritos y fuerza flush a disco', async () => {
    const setCalls: CookiesSetDetails[] = []
    const flushStorageData = vi.fn()
    const flushStore = vi.fn(async () => undefined)
    const mockCookies: Cookie[] = [
      {
        name: 'ESTSAUTH',
        value: 'token-outlook',
        domain: '.login.microsoftonline.com',
        hostOnly: false,
        path: '/',
        secure: true,
        httpOnly: true,
        session: true,
        sameSite: 'no_restriction'
      },
      {
        name: 'ALREADY_PERSISTENT',
        value: 'keep',
        domain: '.office.com',
        hostOnly: false,
        path: '/',
        secure: true,
        httpOnly: true,
        session: false,
        expirationDate: 9_999_999,
        sameSite: 'lax'
      },
      {
        name: 'BANK_SESSION',
        value: 'no-touch',
        domain: 'mibanco.com',
        hostOnly: true,
        path: '/',
        secure: true,
        httpOnly: true,
        session: true,
        sameSite: 'strict'
      }
    ]

    const fakeSession = {
      flushStorageData,
      cookies: {
        get: vi.fn(async () => mockCookies),
        set: vi.fn(async (details: CookiesSetDetails) => {
          setCalls.push(details)
        }),
        flushStore
      }
    } as unknown as Session

    const result = await persistSessionForCleanShutdown(
      fakeSession,
      ['https://outlook.office.com/mail/'],
      1_000_000
    )

    expect(flushStorageData).toHaveBeenCalledTimes(1)
    expect(flushStore).toHaveBeenCalledTimes(1)
    expect(result.persistedSessionCookies).toBe(1)
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0].name).toBe('ESTSAUTH')
    expect(setCalls[0].domain).toBe('.login.microsoftonline.com')
    expect(setCalls[0].expirationDate).toBeGreaterThan(1_000_000)
  })
})

describe('Respaldo bidireccional con Favoritos 3×3 (Desktop ↔ Extensión)', () => {
  it('conserva los favoritos 3×3 al exportar desde Desktop, importar en Extensión y reimportar en Desktop', () => {
    const favorites: FavoriteShortcut[] = [
      {
        id: 'fav-mail',
        title: 'Correo',
        url: 'https://outlook.office.com/mail/',
        favicon: 'https://outlook.office.com/favicon.ico'
      },
      {
        id: 'fav-igac',
        title: 'IGAC',
        url: 'https://emergencia.igac.gov.co/',
        favicon: null
      }
    ]

    const portable = exportDesktopProfileToPortableBackup(
      null,
      createDefaultToolsLibrary(1000),
      { theme: 'light', autoSuspendMinutes: 30 },
      5000,
      favorites
    )

    expect(portable.favorites).toHaveLength(2)

    const extImported = importFullExtensionBackupFromJson(JSON.stringify(portable))
    expect(extImported.ok).toBe(true)
    if (!extImported.ok) return
    expect(extImported.state.favorites.map((f) => f.title)).toEqual(['Correo', 'IGAC'])

    const desktopImported = importPortableBackupToDesktopProfile(JSON.stringify(portable))
    expect(desktopImported.ok).toBe(true)
    if (!desktopImported.ok) return
    expect(desktopImported.data.favorites.map((f) => f.url)).toEqual([
      'https://outlook.office.com/mail/',
      'https://emergencia.igac.gov.co/'
    ])
  })
})

describe('Protección de sesiones de correo y auto-restauración en Extensión MV3', () => {
  it('protege correos web, SSO, videollamadas y Favoritos 3×3 contra suspensión (chrome.tabs.discard)', () => {
    expect(isSensitiveSessionUrl('https://mail.google.com/mail/u/0/#inbox')).toBe(true)
    expect(isSensitiveSessionUrl('https://outlook.office.com/mail/')).toBe(true)
    expect(isSensitiveSessionUrl('https://correo.empresa.gov.co/')).toBe(true)
    expect(isSensitiveSessionUrl('https://webmail.ejemplo.com/')).toBe(true)
    expect(isSensitiveSessionUrl('https://portal.ejemplo.com/roundcube/')).toBe(true)
    expect(isSensitiveSessionUrl('https://login.microsoftonline.com/common/oauth2')).toBe(true)
    expect(isSensitiveSessionUrl('https://meet.google.com/abc-defg-hij')).toBe(true)
    expect(isSensitiveSessionUrl('https://docs.python.org/3/')).toBe(false)

    const makeTab = (url: string): LiveChromeTab => ({
      id: 10,
      index: 0,
      windowId: 1,
      title: 'Test',
      url,
      favicon: null,
      active: false,
      pinned: false,
      discarded: false,
      audible: false,
      groupId: -1,
      lastAccessed: 1000
    })

    expect(isTabEligibleForDiscard(makeTab('https://outlook.office.com/mail/'))).toBe(false)
    expect(
      isTabEligibleForDiscard(makeTab('https://sigac.igac.gov.co/forestWorkplace/'), [
        'https://sigac.igac.gov.co/'
      ])
    ).toBe(false)
    expect(
      isTabEligibleForDiscard(makeTab('https://docs.python.org/3/'), [
        'https://sigac.igac.gov.co/'
      ])
    ).toBe(true)
  })

  it('conserva la pestaña activa en el respaldo y activa auto-restauración sin suspender por defecto', () => {
    const defaults = createDefaultPersistedState(1000)
    expect(defaults.settings.autoSuspendMinutes).toBe(0)
    expect(defaults.settings.autoRestoreSessionOnStartup).toBe(true)

    const backup = buildActiveSessionBackup(
      'ws-general',
      'General',
      [
        {
          id: 1,
          index: 0,
          windowId: 1,
          title: 'Correo',
          url: 'https://outlook.office.com/mail/',
          favicon: null,
          active: false,
          pinned: true,
          discarded: false,
          audible: false,
          groupId: -1,
          lastAccessed: 1000
        },
        {
          id: 2,
          index: 1,
          windowId: 1,
          title: 'SIGAC',
          url: 'https://sigac.igac.gov.co/',
          favicon: null,
          active: true,
          pinned: false,
          discarded: false,
          audible: false,
          groupId: -1,
          lastAccessed: 2000
        }
      ],
      [],
      5000
    )

    expect(backup).not.toBeNull()
    expect(backup?.activeTabUrl).toBe('https://sigac.igac.gov.co/')
    expect(backup?.pinnedTabs).toHaveLength(1)
    expect(backup?.tabs).toHaveLength(1)

    // URLs temporales OAuth de Microsoft se normalizan a la app destino real
    expect(
      normalizeBackupTabUrl(
        'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=9199bf20-a13f-4107-85dc-02114787ef48&scope=https%3A%2F%2Foutlook.office.com%2F.default'
      )
    ).toBe('https://outlook.office.com/mail/')
    expect(
      normalizeBackupTabUrl(
        'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?redirect_uri=https%3A%2F%2Fmiempresa-my.sharepoint.com%2F_forms%2Fdefault.aspx'
      )
    ).toBe('https://miempresa-my.sharepoint.com/')
  })

  it('persiste cookies de sesión para ChatGPT, Notion y correos respetando __Host-, __Secure- y excluyendo Incógnito', () => {
    expect(isSensitiveSessionUrl('https://chatgpt.com/')).toBe(true)
    expect(isSensitiveSessionUrl('https://www.notion.so/my-workspace')).toBe(true)

    const domains = collectSessionKeeperDomains([
      'https://chatgpt.com/c/123',
      'https://www.notion.so/inicio',
      'https://outlook.office.com/mail/'
    ])
    expect(doesChromeCookieMatchDomains('.chatgpt.com', domains)).toBe(true)
    expect(doesChromeCookieMatchDomains('auth.openai.com', domains)).toBe(true)
    expect(doesChromeCookieMatchDomains('.notion.so', domains)).toBe(true)
    expect(doesChromeCookieMatchDomains('.login.microsoftonline.com', domains)).toBe(true)
    expect(doesChromeCookieMatchDomains('unrelated-site.org', domains)).toBe(false)

    // Cookie __Secure- de ChatGPT (session: true) -> se vuelve persistente conservando atributos
    const chatgptDetails = buildPersistentChromeCookieDetails(
      {
        name: '__Secure-next-auth.session-token',
        value: 'tok_xyz',
        domain: 'chatgpt.com',
        hostOnly: true,
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        session: true,
        storeId: '0'
      },
      2_000_000
    )
    expect(chatgptDetails).not.toBeNull()
    expect(chatgptDetails?.url).toBe('https://chatgpt.com/')
    expect(chatgptDetails?.domain).toBeUndefined()
    expect(chatgptDetails?.secure).toBe(true)
    expect(chatgptDetails?.httpOnly).toBe(true)
    expect(chatgptDetails?.expirationDate).toBe(2_000_000)

    // Cookie __Host- exige omitir domain y usar path "/" + https
    const hostPrefixDetails = buildPersistentChromeCookieDetails(
      {
        name: '__Host-session',
        value: 'abc',
        domain: 'www.notion.so',
        hostOnly: false,
        path: '/app',
        secure: true,
        httpOnly: true,
        sameSite: 'strict',
        session: true,
        storeId: '0'
      },
      2_000_000
    )
    expect(hostPrefixDetails?.domain).toBeUndefined()
    expect(hostPrefixDetails?.path).toBe('/')
    expect(hostPrefixDetails?.url).toBe('https://www.notion.so/')

    // Cookies de Incógnito (storeId !== '0') y cookies ya persistentes (session: false) se ignoran
    expect(
      buildPersistentChromeCookieDetails(
        {
          name: 'token_v2',
          value: 'secret',
          domain: '.notion.so',
          hostOnly: false,
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'lax',
          session: true,
          storeId: '1'
        },
        2_000_000
      )
    ).toBeNull()

    expect(
      buildPersistentChromeCookieDetails(
        {
          name: 'SID',
          value: 'yt',
          domain: '.youtube.com',
          hostOnly: false,
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'lax',
          session: false,
          expirationDate: 9_999_999,
          storeId: '0'
        },
        2_000_000
      )
    ).toBeNull()
  })

  it('excluye cookies efímeras de handshake OAuth/CSRF/WAF y particiones cross-site para no corromper inicios de sesión', () => {
    const baseCookie = {
      value: 'val_123',
      domain: '.login.microsoftonline.com',
      hostOnly: false,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'no_restriction' as const,
      session: true,
      storeId: '0'
    }

    // Cookies reales de sesión SÍ deben persistirse
    expect(shouldPersistSessionCookie({ ...baseCookie, name: 'ESTSAUTH' })).toBe(true)
    expect(shouldPersistSessionCookie({ ...baseCookie, domain: '.notion.so', name: 'token_v2' })).toBe(true)
    expect(
      shouldPersistSessionCookie({
        ...baseCookie,
        domain: 'chatgpt.com',
        name: '__Secure-next-auth.session-token'
      })
    ).toBe(true)

    // Cookies efímeras de handshake / CSRF / Cloudflare / vacías / cross-site NO deben persistirse
    expect(shouldPersistSessionCookie({ ...baseCookie, name: 'esctx' })).toBe(false)
    expect(shouldPersistSessionCookie({ ...baseCookie, name: 'esctx-ABC123' })).toBe(false)
    expect(shouldPersistSessionCookie({ ...baseCookie, name: 'buid' })).toBe(false)
    expect(shouldPersistSessionCookie({ ...baseCookie, name: 'OpenIdConnect.nonce.xyz' })).toBe(false)
    expect(
      shouldPersistSessionCookie({
        ...baseCookie,
        domain: 'chatgpt.com',
        name: '__Host-next-auth.csrf-token'
      })
    ).toBe(false)
    expect(shouldPersistSessionCookie({ ...baseCookie, domain: '.notion.com', name: '__cf_bm' })).toBe(
      false
    )
    expect(
      shouldPersistSessionCookie({
        ...baseCookie,
        domain: 'app.notion.com',
        name: 'notion_check_cookie_consent'
      })
    ).toBe(false)
    expect(shouldPersistSessionCookie({ ...baseCookie, name: 'ESTSAUTH', value: '' })).toBe(false)
    expect(
      shouldPersistSessionCookie({
        ...baseCookie,
        name: 'ESTSAUTH',
        partitionKey: { topLevelSite: 'https://app.notion.com', hasCrossSiteAncestor: true }
      })
    ).toBe(false)
  })

  it('normaliza URLs caducadas de login.microsoftonline.com hacia outlook.cloud.microsoft y teams.cloud.microsoft', () => {
    expect(
      normalizeBackupTabUrl(
        'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=123&redirect_uri=https%3A%2F%2Foutlook.cloud.microsoft%2Fmail%2F&nonce=expired'
      )
    ).toBe('https://outlook.cloud.microsoft/mail/')
    expect(
      normalizeBackupTabUrl(
        'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=123&scope=https%3A%2F%2Fteams.cloud.microsoft%2F.default'
      )
    ).toBe('https://teams.cloud.microsoft/')
    expect(isSensitiveSessionUrl('https://outlook.cloud.microsoft/mail/')).toBe(true)
    expect(isSensitiveSessionUrl('https://teams.cloud.microsoft/')).toBe(true)
  })
})
