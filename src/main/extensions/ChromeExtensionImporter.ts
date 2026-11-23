import { readdir, readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type {
  ChromeDetectedExtension,
  ChromeDetectedProfile,
  ChromeDiscoveryResult
} from '@shared/types'
import { chromeExtensionIdSchema, chromeProfileDirSchema } from '@shared/validation'
import {
  compareVersionStrings,
  readExtensionManifest,
  type ParsedExtensionManifest
} from './ExtensionManifestReader'

interface ChromeProfileCacheEntry {
  name?: string
  gaia_name?: string
  user_name?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getDefaultChromeUserDataDir(): string {
  if (process.env.NEXO_CHROME_USER_DATA_DIR) {
    return process.env.NEXO_CHROME_USER_DATA_DIR
  }
  const localAppData = process.env.LOCALAPPDATA || ''
  return join(localAppData, 'Google', 'Chrome', 'User Data')
}

function sortChromeProfileNames(a: string, b: string): number {
  if (a === 'Default') return -1
  if (b === 'Default') return 1

  const matchA = /^Profile (\d+)$/.exec(a)
  const matchB = /^Profile (\d+)$/.exec(b)
  if (matchA && matchB) {
    return Number.parseInt(matchA[1], 10) - Number.parseInt(matchB[1], 10)
  }
  if (matchA) return -1
  if (matchB) return 1

  return a.localeCompare(b, 'es', { sensitivity: 'base' })
}

/**
 * Escanea en solo lectura los perfiles y extensiones locales de Google Chrome
 * sin depender de Electron ni modificar ningún archivo del usuario en Chrome.
 */
export class ChromeExtensionImporter {
  private readonly chromeUserDataDir: string

  constructor(chromeUserDataDir?: string) {
    this.chromeUserDataDir = resolve(chromeUserDataDir ?? getDefaultChromeUserDataDir())
  }

  public async discover(
    installedChromeIds: ReadonlySet<string>
  ): Promise<ChromeDiscoveryResult> {
    if (!(await this.isExistingDirectory(this.chromeUserDataDir))) {
      return {
        found: false,
        chromeUserDataDir: this.chromeUserDataDir,
        profiles: []
      }
    }

    const profileCache = await this.readLocalStateProfileCache()

    let entries
    try {
      entries = await readdir(this.chromeUserDataDir, { withFileTypes: true })
    } catch (error) {
      return {
        found: false,
        chromeUserDataDir: this.chromeUserDataDir,
        profiles: [],
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo leer la carpeta de perfiles de Google Chrome.'
      }
    }

    const candidateProfileDirs = entries
      .filter((entry) => entry.isDirectory() && chromeProfileDirSchema.safeParse(entry.name).success)
      .map((entry) => entry.name)
      .sort(sortChromeProfileNames)

    const detectedProfiles: ChromeDetectedProfile[] = []

    for (const dirName of candidateProfileDirs) {
      const extensionsDir = join(this.chromeUserDataDir, dirName, 'Extensions')
      if (!(await this.isExistingDirectory(extensionsDir))) {
        continue
      }

      const extensions = await this.scanProfileExtensionsDir(extensionsDir, installedChromeIds)
      const cacheEntry = profileCache.get(dirName)

      const displayName =
        this.nonEmptyString(cacheEntry?.name) ??
        this.nonEmptyString(cacheEntry?.gaia_name) ??
        dirName
      const accountEmail = this.nonEmptyString(cacheEntry?.user_name)

      detectedProfiles.push({
        directoryName: dirName,
        displayName,
        accountEmail,
        extensions
      })
    }

    return {
      found: true,
      chromeUserDataDir: this.chromeUserDataDir,
      profiles: detectedProfiles
    }
  }

  /**
   * Resuelve y valida estrictamente la ruta de la versión más reciente de una extensión
   * dentro de un perfil de Google Chrome, impidiendo cualquier intento de path traversal.
   */
  public async resolveExtensionSourcePath(
    chromeProfileDir: string,
    chromeExtensionId: string
  ): Promise<string | null> {
    const safeProfileDir = chromeProfileDirSchema.parse(chromeProfileDir)
    const safeExtId = chromeExtensionIdSchema.parse(chromeExtensionId)

    const extBaseDir = resolve(
      this.chromeUserDataDir,
      safeProfileDir,
      'Extensions',
      safeExtId
    )
    if (!this.isStrictlyInsideRoot(extBaseDir)) {
      return null
    }

    const latest = await this.findLatestValidVersion(extBaseDir)
    if (!latest || !this.isStrictlyInsideRoot(latest.dirPath)) {
      return null
    }

    return latest.dirPath
  }

  private async readLocalStateProfileCache(): Promise<Map<string, ChromeProfileCacheEntry>> {
    const result = new Map<string, ChromeProfileCacheEntry>()
    const localStatePath = join(this.chromeUserDataDir, 'Local State')

    try {
      const rawText = await readFile(localStatePath, 'utf8')
      const parsed = JSON.parse(rawText) as unknown
      if (!isRecord(parsed) || !isRecord(parsed.profile) || !isRecord(parsed.profile.info_cache)) {
        return result
      }

      for (const [dirName, entry] of Object.entries(parsed.profile.info_cache)) {
        if (!isRecord(entry)) {
          continue
        }
        result.set(dirName, {
          name: typeof entry.name === 'string' ? entry.name : undefined,
          gaia_name: typeof entry.gaia_name === 'string' ? entry.gaia_name : undefined,
          user_name: typeof entry.user_name === 'string' ? entry.user_name : undefined
        })
      }
    } catch {
      // Local State puede no existir o estar bloqueado; degradar con gracia
    }

    return result
  }

  private async scanProfileExtensionsDir(
    extensionsDir: string,
    installedChromeIds: ReadonlySet<string>
  ): Promise<ChromeDetectedExtension[]> {
    let extEntries
    try {
      extEntries = await readdir(extensionsDir, { withFileTypes: true })
    } catch {
      return []
    }

    const detected: ChromeDetectedExtension[] = []

    for (const entry of extEntries) {
      if (!entry.isDirectory()) {
        continue
      }
      if (!chromeExtensionIdSchema.safeParse(entry.name).success) {
        continue
      }

      const extBaseDir = join(extensionsDir, entry.name)
      const latest = await this.findLatestValidVersion(extBaseDir)
      if (!latest) {
        continue
      }

      const { manifest } = latest
      if (manifest.name.trim().length === 0) {
        continue
      }

      detected.push({
        chromeExtensionId: entry.name,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        manifestVersion: manifest.manifestVersion,
        iconDataUrl: manifest.iconDataUrl,
        popupPath: manifest.popupPath,
        alreadyInstalled: installedChromeIds.has(entry.name),
        compatibilityWarnings: manifest.compatibilityWarnings
      })
    }

    detected.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))
    return detected
  }

  private async findLatestValidVersion(
    extBaseDir: string
  ): Promise<{ dirPath: string; manifest: ParsedExtensionManifest } | null> {
    let versionEntries
    try {
      versionEntries = await readdir(extBaseDir, { withFileTypes: true })
    } catch {
      return null
    }

    const versionDirs = versionEntries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => compareVersionStrings(b, a))

    for (const versionName of versionDirs) {
      const candidateDir = resolve(extBaseDir, versionName)
      if (!this.isStrictlyInsideRoot(candidateDir)) {
        continue
      }
      const manifest = await readExtensionManifest(candidateDir)
      if (manifest) {
        return { dirPath: candidateDir, manifest }
      }
    }

    return null
  }

  private isStrictlyInsideRoot(targetPath: string): boolean {
    const rel = relative(this.chromeUserDataDir, targetPath)
    return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
  }

  private async isExistingDirectory(dirPath: string): Promise<boolean> {
    try {
      const info = await stat(dirPath)
      return info.isDirectory()
    } catch {
      return false
    }
  }

  private nonEmptyString(value: string | undefined): string | null {
    if (!value) {
      return null
    }
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }
}
