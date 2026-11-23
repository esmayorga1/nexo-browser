import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEARCH_ENGINE_URL,
  INTERNAL_NEWTAB_URL
} from '@shared/constants'
import {
  formatAddressBarUrl,
  getUrlSecurityLevel,
  isAllowedRemoteUrl,
  isInternalUrl,
  isSafeNavigationTarget,
  resolveOmniboxInput
} from '@shared/url'

describe('resolveOmniboxInput', () => {
  it('resuelve una entrada vacía o con espacios a nexo://newtab como URL interna', () => {
    expect(resolveOmniboxInput('')).toEqual({
      ok: true,
      url: INTERNAL_NEWTAB_URL,
      kind: 'internal'
    })
    expect(resolveOmniboxInput('   \t\n  ')).toEqual({
      ok: true,
      url: INTERNAL_NEWTAB_URL,
      kind: 'internal'
    })
  })

  it('resuelve nexo://newtab sin distinguir mayúsculas ni espacios externos', () => {
    expect(resolveOmniboxInput('nexo://newtab')).toEqual({
      ok: true,
      url: INTERNAL_NEWTAB_URL,
      kind: 'internal'
    })
    expect(resolveOmniboxInput('  NEXO://NEWTAB  ')).toEqual({
      ok: true,
      url: INTERNAL_NEWTAB_URL,
      kind: 'internal'
    })
  })

  it('acepta URLs https:// y http:// válidas como navegación directa', () => {
    expect(resolveOmniboxInput('https://example.com')).toEqual({
      ok: true,
      url: 'https://example.com/',
      kind: 'url'
    })
    expect(resolveOmniboxInput('https://electronjs.org/docs/latest?lang=es')).toEqual({
      ok: true,
      url: 'https://electronjs.org/docs/latest?lang=es',
      kind: 'url'
    })
    expect(resolveOmniboxInput('http://example.org/inicio')).toEqual({
      ok: true,
      url: 'http://example.org/inicio',
      kind: 'url'
    })
  })

  it('rechaza URLs http/https con sintaxis inválida', () => {
    const result = resolveOmniboxInput('https://')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toContain('formato válido')
    }
  })

  it('antepone https:// a dominios sin protocolo', () => {
    expect(resolveOmniboxInput('github.com')).toEqual({
      ok: true,
      url: 'https://github.com/',
      kind: 'url'
    })
    expect(resolveOmniboxInput('es.wikipedia.org/wiki/Electron')).toEqual({
      ok: true,
      url: 'https://es.wikipedia.org/wiki/Electron',
      kind: 'url'
    })
  })

  it('antepone http:// a direcciones localhost e IPv4 locales con o sin puerto', () => {
    expect(resolveOmniboxInput('localhost:3000')).toEqual({
      ok: true,
      url: 'http://localhost:3000',
      kind: 'url'
    })
    expect(resolveOmniboxInput('127.0.0.1:8080/api')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:8080/api',
      kind: 'url'
    })
    expect(resolveOmniboxInput('localhost')).toEqual({
      ok: true,
      url: 'http://localhost',
      kind: 'url'
    })
  })

  it('convierte consultas con espacios o palabras sueltas en búsquedas de Google', () => {
    expect(resolveOmniboxInput('electron webcontentsview')).toEqual({
      ok: true,
      url: `${DEFAULT_SEARCH_ENGINE_URL}electron%20webcontentsview`,
      kind: 'search'
    })
    expect(resolveOmniboxInput('noticias')).toEqual({
      ok: true,
      url: `${DEFAULT_SEARCH_ENGINE_URL}noticias`,
      kind: 'search'
    })
  })

  it('permite usar un motor de búsqueda personalizado', () => {
    const customEngine = 'https://duckduckgo.com/?q='
    expect(resolveOmniboxInput('navegador nexo', customEngine)).toEqual({
      ok: true,
      url: 'https://duckduckgo.com/?q=navegador%20nexo',
      kind: 'search'
    })
  })

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'file:///C:/Windows/win.ini',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'chrome://settings',
    'ftp://example.com',
    'blob:https://example.com/recurso',
    'view-source:https://example.com',
    'nexo://configuracion-desconocida'
  ])('bloquea estrictamente el protocolo peligroso o no permitido: %s', (dangerousInput) => {
    const result = resolveOmniboxInput(dangerousInput)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason.length).toBeGreaterThan(0)
    }
  })
})

describe('utilidades de validación y seguridad de URLs', () => {
  it('isAllowedRemoteUrl permite únicamente http y https válidos', () => {
    expect(isAllowedRemoteUrl('https://github.com')).toBe(true)
    expect(isAllowedRemoteUrl('http://127.0.0.1:8080')).toBe(true)

    expect(isAllowedRemoteUrl('nexo://newtab')).toBe(false)
    expect(isAllowedRemoteUrl('file:///C:/Windows/win.ini')).toBe(false)
    expect(isAllowedRemoteUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedRemoteUrl('ftp://example.com')).toBe(false)
    expect(isAllowedRemoteUrl('github.com')).toBe(false)
    expect(isAllowedRemoteUrl('')).toBe(false)
  })

  it('isInternalUrl identifica únicamente las páginas internas permitidas', () => {
    expect(isInternalUrl('nexo://newtab')).toBe(true)
    expect(isInternalUrl('  NEXO://NEWTAB  ')).toBe(true)

    expect(isInternalUrl('nexo://settings')).toBe(false)
    expect(isInternalUrl('https://example.com')).toBe(false)
    expect(isInternalUrl('')).toBe(false)
  })

  it('isSafeNavigationTarget combina páginas internas permitidas y URLs remotas seguras', () => {
    expect(isSafeNavigationTarget('nexo://newtab')).toBe(true)
    expect(isSafeNavigationTarget('https://example.com')).toBe(true)
    expect(isSafeNavigationTarget('http://localhost:3000')).toBe(true)

    expect(isSafeNavigationTarget('javascript:alert(1)')).toBe(false)
    expect(isSafeNavigationTarget('file:///C:/Windows/win.ini')).toBe(false)
    expect(isSafeNavigationTarget('data:text/html,hola')).toBe(false)
    expect(isSafeNavigationTarget('chrome://settings')).toBe(false)
    expect(isSafeNavigationTarget('ftp://example.com')).toBe(false)
    expect(isSafeNavigationTarget('')).toBe(false)
  })

  it('formatAddressBarUrl oculta URLs internas o vacías y conserva URLs remotas', () => {
    expect(formatAddressBarUrl('')).toBe('')
    expect(formatAddressBarUrl('nexo://newtab')).toBe('')
    expect(formatAddressBarUrl('NEXO://NEWTAB')).toBe('')
    expect(formatAddressBarUrl('https://github.com/electron/electron')).toBe(
      'https://github.com/electron/electron'
    )
    expect(formatAddressBarUrl('http://localhost:3000/panel')).toBe(
      'http://localhost:3000/panel'
    )
  })

  it('getUrlSecurityLevel clasifica correctamente URLs internas, seguras e inseguras', () => {
    expect(getUrlSecurityLevel('')).toBe('internal')
    expect(getUrlSecurityLevel('nexo://newtab')).toBe('internal')
    expect(getUrlSecurityLevel('  NEXO://NEWTAB ')).toBe('internal')

    expect(getUrlSecurityLevel('https://example.com')).toBe('secure')
    expect(getUrlSecurityLevel('https://sub.dominio.org/ruta')).toBe('secure')

    expect(getUrlSecurityLevel('http://example.com')).toBe('insecure')
    expect(getUrlSecurityLevel('http://localhost:3000')).toBe('insecure')
    expect(getUrlSecurityLevel('cadena-no-valida')).toBe('insecure')
  })
})
