import { describe, expect, it } from 'vitest'
import {
  parsePopupDimensions,
  shouldAllowPopupWindow
} from '../../src/main/navigation/NavigationPolicy'
import {
  buildCleanChromeUserAgentFallback,
  sanitizeBrowserUserAgent
} from '../../src/main/navigation/userAgent'
import { PermissionService } from '../../src/main/permissions/PermissionService'
import type { ProfileStoragePort } from '../../src/main/persistence/StoragePort'

describe('política de ventanas emergentes (OAuth y enlaces target=_blank)', () => {
  it('permite popups con disposition new-window o features de tamaño', () => {
    expect(
      shouldAllowPopupWindow({
        url: 'https://example.com/login',
        disposition: 'new-window',
        features: 'width=500,height=650'
      })
    ).toBe(true)

    expect(
      shouldAllowPopupWindow({
        url: 'https://example.com/pay',
        disposition: 'foreground-tab',
        features: 'popup=yes,width=480,height=600'
      })
    ).toBe(true)
  })

  it('permite ventanas about:blank, frames con nombre y URLs OAuth (Google/Notion/Apple/OpenAI)', () => {
    expect(shouldAllowPopupWindow({ url: 'about:blank', disposition: 'foreground-tab' })).toBe(true)
    expect(
      shouldAllowPopupWindow({
        url: 'https://example.com/auth',
        disposition: 'foreground-tab',
        frameName: 'oauth_window'
      })
    ).toBe(true)
    expect(
      shouldAllowPopupWindow({
        url: 'https://accounts.google.com/o/oauth2/v2/auth',
        disposition: 'foreground-tab'
      })
    ).toBe(true)
    expect(
      shouldAllowPopupWindow({
        url: 'https://accounts.youtube.com/accounts/CheckConnection',
        disposition: 'foreground-tab'
      })
    ).toBe(true)
    expect(
      shouldAllowPopupWindow({
        url: 'https://app.notion.com/googlepopupredirect?callbackType=popup',
        disposition: 'foreground-tab'
      })
    ).toBe(true)
    expect(
      shouldAllowPopupWindow({
        url: 'https://appleid.apple.com/auth/authorize',
        disposition: 'foreground-tab'
      })
    ).toBe(true)
  })

  it('mantiene enlaces normales target=_blank como nuevas pestañas (no ventana emergente)', () => {
    expect(
      shouldAllowPopupWindow({
        url: 'https://es.wikipedia.org/wiki/Electron',
        disposition: 'foreground-tab',
        frameName: '_blank',
        features: ''
      })
    ).toBe(false)
    expect(
      shouldAllowPopupWindow({
        url: 'https://github.com/electron/electron',
        disposition: 'background-tab',
        frameName: '',
        features: ''
      })
    ).toBe(false)
  })

  it('acota correctamente las dimensiones solicitadas en features', () => {
    expect(parsePopupDimensions('width=520,height=640')).toEqual({ width: 520, height: 640 })
    expect(parsePopupDimensions('width=100,height=200')).toEqual({ width: 400, height: 460 })
    expect(parsePopupDimensions('width=5000,height=3000')).toEqual({ width: 1200, height: 900 })
    expect(parsePopupDimensions(undefined)).toEqual({ width: 540, height: 680 })
  })
})

describe('normalización de User-Agent para compatibilidad OAuth', () => {
  it('elimina tokens Electron, nexo-browser y Nexo y reduce la versión de Chrome', () => {
    const devUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) nexo-browser/0.1.0 Chrome/156.0.8078.100 Electron/45.4.1 Safari/537.36'
    expect(sanitizeBrowserUserAgent(devUa, ['nexo-browser'])).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
    )

    const packagedUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Nexo/0.1.0 Chrome/156.0.8078.100 Electron/45.4.1 Safari/537.36'
    expect(sanitizeBrowserUserAgent(packagedUa, ['Nexo'])).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
    )
  })

  it('proporciona un User-Agent Chromium limpio de respaldo si la entrada queda vacía', () => {
    expect(sanitizeBrowserUserAgent('Electron/45.4.1 Nexo/0.1.0')).toMatch(
      /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\).*Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/
    )
    expect(buildCleanChromeUserAgentFallback('142.0.1234.5')).toContain('Chrome/142.0.0.0')
  })
})

describe('permisos de acceso a almacenamiento para flujos OAuth embebidos', () => {
  const dummyStorage = {
    loadProfilePermissions: async () => [],
    saveProfilePermissions: async () => {}
  } as unknown as ProfileStoragePort

  it('permite storage-access solo en orígenes https:// y mantiene deny-by-default en http:// o desconocidos', () => {
    const service = new PermissionService(dummyStorage)

    expect(service.checkPermission('default', 'storage-access', 'https://accounts.google.com/')).toBe(
      true
    )
    expect(
      service.checkPermission('default', 'top-level-storage-access', 'https://app.notion.com/')
    ).toBe(true)
    expect(service.checkPermission('default', 'storage-access', 'http://example.com/')).toBe(false)
    expect(service.checkPermission('default', 'storage-access', 'file:///C:/test.html')).toBe(false)
    expect(service.checkPermission('default', 'unknown-sensitive-perm', 'https://app.notion.com/')).toBe(
      false
    )
  })
})
