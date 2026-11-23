import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ChromeExtensionImporter } from '../../src/main/extensions/ChromeExtensionImporter'
import {
  compareVersionStrings,
  readExtensionManifest
} from '../../src/main/extensions/ExtensionManifestReader'

const SAMPLE_CHROME_EXT_ID = 'abcdefghijklmnopabcdefghijklmnop'

describe('ExtensionManifestReader y ChromeExtensionImporter', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'nexo-extensions-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('compareVersionStrings', () => {
    it('compara versiones numéricas de forma semántica y no lexicográfica', () => {
      expect(compareVersionStrings('1.10.0', '1.2.9')).toBeGreaterThan(0)
      expect(compareVersionStrings('1.2.9', '1.10.0')).toBeLessThan(0)
      expect(compareVersionStrings('1.2.0', '1.2')).toBe(0)
      expect(compareVersionStrings('2.0_10', '2.0_2')).toBeGreaterThan(0)
    })
  })

  describe('readExtensionManifest', () => {
    it('resuelve mensajes localizados __MSG_*__ desde _locales/es y hace fallback a _locales/en', async () => {
      const extEsDir = path.join(tempDir, 'ext-es')
      await mkdir(path.join(extEsDir, '_locales', 'es'), { recursive: true })
      await mkdir(path.join(extEsDir, '_locales', 'en'), { recursive: true })

      await writeFile(
        path.join(extEsDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: '__MSG_extName__',
          description: '__MSG_extDesc__',
          default_locale: 'en',
          version: '1.0.0'
        }),
        'utf8'
      )
      await writeFile(
        path.join(extEsDir, '_locales', 'es', 'messages.json'),
        JSON.stringify({
          extName: { message: 'Nombre en Español' }
        }),
        'utf8'
      )
      await writeFile(
        path.join(extEsDir, '_locales', 'en', 'messages.json'),
        JSON.stringify({
          extName: { message: 'English Name' },
          extDesc: { message: 'Fallback English Description' }
        }),
        'utf8'
      )

      const parsed = await readExtensionManifest(extEsDir)
      expect(parsed).not.toBeNull()
      expect(parsed?.name).toBe('Nombre en Español')
      expect(parsed?.description).toBe('Fallback English Description')
    })

    it('hace fallback completo a _locales/en cuando no existe _locales/es', async () => {
      const extEnDir = path.join(tempDir, 'ext-en-only')
      await mkdir(path.join(extEnDir, '_locales', 'en'), { recursive: true })

      await writeFile(
        path.join(extEnDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: '__MSG_extName__',
          version: '2.1.0'
        }),
        'utf8'
      )
      await writeFile(
        path.join(extEnDir, '_locales', 'en', 'messages.json'),
        JSON.stringify({
          extName: { message: 'English Fallback Extension' }
        }),
        'utf8'
      )

      const parsed = await readExtensionManifest(extEnDir)
      expect(parsed).not.toBeNull()
      expect(parsed?.name).toBe('English Fallback Extension')
    })

    it('convierte iconos PNG y SVG válidos a iconDataUrl', async () => {
      const extPngDir = path.join(tempDir, 'ext-png')
      await mkdir(path.join(extPngDir, 'icons'), { recursive: true })
      const fakePngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      await writeFile(path.join(extPngDir, 'icons', 'icon48.png'), fakePngBytes)
      await writeFile(
        path.join(extPngDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: 'Con PNG',
          version: '1.0.0',
          icons: { '48': 'icons/icon48.png' }
        }),
        'utf8'
      )

      const parsedPng = await readExtensionManifest(extPngDir)
      expect(parsedPng?.iconDataUrl).toBe(
        `data:image/png;base64,${fakePngBytes.toString('base64')}`
      )

      const extSvgDir = path.join(tempDir, 'ext-svg')
      await mkdir(extSvgDir, { recursive: true })
      const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"></svg>'
      await writeFile(path.join(extSvgDir, 'logo.svg'), svgContent, 'utf8')
      await writeFile(
        path.join(extSvgDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: 'Con SVG',
          version: '1.0.0',
          action: { default_icon: 'logo.svg' }
        }),
        'utf8'
      )

      const parsedSvg = await readExtensionManifest(extSvgDir)
      expect(parsedSvg?.iconDataUrl).toBe(
        `data:image/svg+xml;base64,${Buffer.from(svgContent, 'utf8').toString('base64')}`
      )
    })

    it('rechaza rutas de icono fuera de la carpeta de la extensión (path traversal)', async () => {
      const secretPng = path.join(tempDir, 'secret.png')
      await writeFile(secretPng, Buffer.from([0x89, 0x50, 0x4e, 0x47]))

      const extDir = path.join(tempDir, 'nested', 'ext-maliciosa')
      await mkdir(extDir, { recursive: true })
      await writeFile(
        path.join(extDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: 'Intento Traversal',
          version: '1.0.0',
          icons: { '48': '../../secret.png' },
          action: { default_popup: '../../secret.png' }
        }),
        'utf8'
      )

      const parsed = await readExtensionManifest(extDir)
      expect(parsed).not.toBeNull()
      expect(parsed?.iconDataUrl).toBeNull()
      expect(parsed?.popupPath).toBeNull()
    })

    it('genera compatibilityWarnings cuando el manifest declara identity, sidePanel o manifest_version 2', async () => {
      const extWarnDir = path.join(tempDir, 'ext-warnings')
      await mkdir(extWarnDir, { recursive: true })
      await writeFile(
        path.join(extWarnDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 2,
          name: 'Extensión Legacy',
          version: '1.0.0',
          permissions: ['identity', 'sidePanel']
        }),
        'utf8'
      )

      const parsed = await readExtensionManifest(extWarnDir)
      expect(parsed).not.toBeNull()
      expect(parsed?.compatibilityWarnings.length).toBeGreaterThanOrEqual(3)
      expect(
        parsed?.compatibilityWarnings.some((warning) => warning.includes('Manifest V2'))
      ).toBe(true)
      expect(
        parsed?.compatibilityWarnings.some((warning) => warning.includes('chrome.identity'))
      ).toBe(true)
      expect(
        parsed?.compatibilityWarnings.some((warning) => warning.includes('chrome.sidePanel'))
      ).toBe(true)

      // Manifest V3 limpio no genera advertencias
      const cleanDir = path.join(tempDir, 'ext-clean')
      await mkdir(cleanDir, { recursive: true })
      await writeFile(
        path.join(cleanDir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: 'Extensión Limpia',
          version: '1.0.0',
          permissions: ['storage']
        }),
        'utf8'
      )

      const parsedClean = await readExtensionManifest(cleanDir)
      expect(parsedClean?.compatibilityWarnings).toEqual([])
    })
  })

  describe('ChromeExtensionImporter', () => {
    async function createMockChromeUserData(): Promise<string> {
      const chromeRoot = path.join(tempDir, 'Chrome', 'User Data')
      const extBaseDir = path.join(chromeRoot, 'Default', 'Extensions', SAMPLE_CHROME_EXT_ID)
      const v1Dir = path.join(extBaseDir, '1.0.0')
      const v2Dir = path.join(extBaseDir, '1.2.0')

      await mkdir(v1Dir, { recursive: true })
      await mkdir(path.join(v2Dir, '_locales', 'es'), { recursive: true })

      await writeFile(
        path.join(chromeRoot, 'Local State'),
        JSON.stringify({
          profile: {
            info_cache: {
              Default: {
                name: 'Personal',
                user_name: 'usuario@gmail.com'
              }
            }
          }
        }),
        'utf8'
      )

      await writeFile(
        path.join(v1Dir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: 'Versión Antigua',
          version: '1.0.0'
        }),
        'utf8'
      )

      await writeFile(
        path.join(v2Dir, 'manifest.json'),
        JSON.stringify({
          manifest_version: 3,
          name: '__MSG_extName__',
          default_locale: 'es',
          version: '1.2.0',
          action: { default_popup: 'popup.html' }
        }),
        'utf8'
      )

      await writeFile(
        path.join(v2Dir, '_locales', 'es', 'messages.json'),
        JSON.stringify({
          extName: { message: 'Mi Extensión Localizada' }
        }),
        'utf8'
      )

      return chromeRoot
    }

    it('detecta perfil, correo, selecciona la versión 1.2.0, resuelve el nombre localizado y marca alreadyInstalled', async () => {
      const chromeRoot = await createMockChromeUserData()
      const importer = new ChromeExtensionImporter(chromeRoot)

      const discoveryNotInstalled = await importer.discover(new Set())
      expect(discoveryNotInstalled.found).toBe(true)
      expect(discoveryNotInstalled.profiles).toHaveLength(1)

      const profile = discoveryNotInstalled.profiles[0]
      expect(profile.directoryName).toBe('Default')
      expect(profile.displayName).toBe('Personal')
      expect(profile.accountEmail).toBe('usuario@gmail.com')
      expect(profile.extensions).toHaveLength(1)

      const ext = profile.extensions[0]
      expect(ext.chromeExtensionId).toBe(SAMPLE_CHROME_EXT_ID)
      expect(ext.version).toBe('1.2.0')
      expect(ext.name).toBe('Mi Extensión Localizada')
      expect(ext.popupPath).toBe('popup.html')
      expect(ext.alreadyInstalled).toBe(false)

      const discoveryInstalled = await importer.discover(new Set([SAMPLE_CHROME_EXT_ID]))
      expect(discoveryInstalled.profiles[0].extensions[0].alreadyInstalled).toBe(true)
    })

    it('resuelve la ruta de la última versión y rechaza path traversal o IDs inválidos en resolveExtensionSourcePath', async () => {
      const chromeRoot = await createMockChromeUserData()
      const importer = new ChromeExtensionImporter(chromeRoot)

      const resolved = await importer.resolveExtensionSourcePath(
        'Default',
        SAMPLE_CHROME_EXT_ID
      )
      expect(resolved).toBe(
        path.resolve(chromeRoot, 'Default', 'Extensions', SAMPLE_CHROME_EXT_ID, '1.2.0')
      )

      await expect(
        importer.resolveExtensionSourcePath('../Default', SAMPLE_CHROME_EXT_ID)
      ).rejects.toThrow()
      await expect(
        importer.resolveExtensionSourcePath('Default', '../evil')
      ).rejects.toThrow()
      await expect(
        importer.resolveExtensionSourcePath('Default', 'q'.repeat(32))
      ).rejects.toThrow()
    })
  })
})
