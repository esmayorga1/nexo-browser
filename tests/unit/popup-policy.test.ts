import { describe, expect, it } from 'vitest'
import {
  parsePopupDimensions,
  shouldAllowPopupWindow
} from '../../src/main/navigation/NavigationPolicy'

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

  it('permite ventanas about:blank, frames con nombre y URLs OAuth (Google/Apple/OpenAI)', () => {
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
