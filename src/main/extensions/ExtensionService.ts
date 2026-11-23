import type { Session } from 'electron'
import { randomUUID } from 'node:crypto'
import { cp, mkdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  ChromeDiscoveryResult,
  ExtensionActionResult,
  ExtensionInstallSource,
  ImportChromeExtensionPayload,
  InstalledExtensionState
} from '@shared/types'
import type {
  PersistedExtensionRecord,
  ProfileStoragePort
} from '../persistence/StoragePort'
import type { ProfileSessionService } from '../profiles/ProfileSessionService'
import type { ChromeExtensionImporter } from './ChromeExtensionImporter'
import type { ChromeExtensionsRuntime } from './ChromeExtensionsRuntime'
import { readExtensionManifest } from './ExtensionManifestReader'

function makeExtensionKey(profileId: string, extensionId: string): string {
  return `${profileId}:${extensionId}`
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message
  }
  return 'Error desconocido al cargar la extensión.'
}

export interface ExtensionPopupTarget {
  extension: InstalledExtensionState
  partition: string
}

export interface ExtensionServiceDependencies {
  storage: ProfileStoragePort
  profileService: ProfileSessionService
  chromeImporter: ChromeExtensionImporter
}

/**
 * Orquesta las extensiones de Chromium aisladas por perfil:
 * carga perezosa por perfil, importación desde Google Chrome, instalación desde carpeta local,
 * activación/desactivación, fijado en barra y desinstalación segura.
 */
export class ExtensionService {
  private readonly loadedProfiles = new Set<string>()
  private readonly recordsByProfile = new Map<string, PersistedExtensionRecord[]>()
  private readonly runtimeIdByExtKey = new Map<string, string>()
  private readonly loadErrorByExtKey = new Map<string, string | null>()
  private runtime: ChromeExtensionsRuntime | null = null

  constructor(private readonly deps: ExtensionServiceDependencies) {}

  public setRuntime(runtime: ChromeExtensionsRuntime): void {
    this.runtime = runtime
  }

  public isLoadedExtensionUrl(profileId: string, rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'chrome-extension:') {
        return false
      }
      const hostId = parsed.hostname
      const records = this.recordsByProfile.get(profileId) ?? []
      return records.some((record) => {
        const runtimeId = this.runtimeIdByExtKey.get(makeExtensionKey(profileId, record.id))
        return Boolean(runtimeId && runtimeId === hostId)
      })
    } catch {
      return false
    }
  }

  public async ensureProfileExtensionsLoaded(profileId: string): Promise<void> {
    if (this.loadedProfiles.has(profileId)) {
      return
    }
    this.loadedProfiles.add(profileId)

    const records = await this.deps.storage.loadProfileExtensions(profileId)
    this.recordsByProfile.set(profileId, records)

    const profileSession = this.deps.profileService.getSessionForProfile(profileId)
    // Registrar preloads de chrome.tabs / chrome.windows / service-worker ANTES de loadExtension
    this.runtime?.ensureInitialized(profileId, profileSession)
    const extensionsDir = this.deps.storage.getProfileExtensionsDir(profileId)

    for (const record of records) {
      if (!record.enabled) {
        continue
      }

      const key = makeExtensionKey(profileId, record.id)
      const extDir = join(extensionsDir, record.folderName)

      if (!(await this.hasManifestFile(extDir))) {
        this.runtimeIdByExtKey.delete(key)
        this.loadErrorByExtKey.set(
          key,
          'No se encontraron los archivos de la extensión en el perfil.'
        )
        continue
      }

      try {
        const loaded = await profileSession.extensions.loadExtension(extDir, {
          allowFileAccess: false
        })
        this.runtimeIdByExtKey.set(key, loaded.id)
        this.loadErrorByExtKey.set(key, null)
      } catch (error) {
        this.runtimeIdByExtKey.delete(key)
        this.loadErrorByExtKey.set(key, formatErrorMessage(error))
      }
    }
  }

  public listExtensionsForProfile(profileId: string): InstalledExtensionState[] {
    const records = this.recordsByProfile.get(profileId) ?? []
    return records.map((record) => this.toInstalledState(profileId, record))
  }

  public async discoverChromeExtensions(profileId: string): Promise<ChromeDiscoveryResult> {
    await this.ensureProfileExtensionsLoaded(profileId)

    const records = this.recordsByProfile.get(profileId) ?? []
    const installedChromeIds = new Set<string>()
    for (const record of records) {
      if (record.chromeExtensionId) {
        installedChromeIds.add(record.chromeExtensionId)
      }
    }

    return this.deps.chromeImporter.discover(installedChromeIds)
  }

  public async importFromChrome(
    profileId: string,
    payload: ImportChromeExtensionPayload
  ): Promise<ExtensionActionResult> {
    await this.ensureProfileExtensionsLoaded(profileId)

    const records = this.getOrCreateProfileRecords(profileId)
    const alreadyInstalled = records.some(
      (record) => record.chromeExtensionId === payload.chromeExtensionId
    )
    if (alreadyInstalled) {
      return {
        ok: false,
        error: 'Esta extensión de Google Chrome ya está instalada en el perfil activo.'
      }
    }

    let sourceDir: string | null
    try {
      sourceDir = await this.deps.chromeImporter.resolveExtensionSourcePath(
        payload.chromeProfileDir,
        payload.chromeExtensionId
      )
    } catch {
      return {
        ok: false,
        error: 'Los identificadores de perfil o extensión de Google Chrome no son válidos.'
      }
    }

    if (!sourceDir) {
      return {
        ok: false,
        error: 'No se encontró una versión válida de esta extensión en Google Chrome.'
      }
    }

    return this.installFromSourceDir(
      profileId,
      sourceDir,
      'chrome-import',
      payload.chromeExtensionId
    )
  }

  public async installFromLocalFolder(
    profileId: string,
    sourceDir: string
  ): Promise<ExtensionActionResult> {
    await this.ensureProfileExtensionsLoaded(profileId)
    return this.installFromSourceDir(profileId, sourceDir, 'local-folder', null)
  }

  public async setExtensionEnabled(
    profileId: string,
    extensionId: string,
    enabled: boolean
  ): Promise<ExtensionActionResult> {
    await this.ensureProfileExtensionsLoaded(profileId)

    const records = this.getOrCreateProfileRecords(profileId)
    const record = records.find((item) => item.id === extensionId)
    if (!record) {
      return { ok: false, error: 'No se encontró la extensión especificada.' }
    }

    const key = makeExtensionKey(profileId, record.id)
    const profileSession = this.deps.profileService.getSessionForProfile(profileId)

    if (!enabled) {
      const runtimeId = this.runtimeIdByExtKey.get(key)
      if (runtimeId) {
        try {
          profileSession.extensions.removeExtension(runtimeId)
        } catch {
          // Ignorar si ya fue descargada por Chromium
        }
        this.runtimeIdByExtKey.delete(key)
      }
      record.enabled = false
      this.loadErrorByExtKey.set(key, null)
      await this.deps.storage.saveProfileExtensions(profileId, records)

      return {
        ok: true,
        extension: this.toInstalledState(profileId, record)
      }
    }

    const extDir = join(this.deps.storage.getProfileExtensionsDir(profileId), record.folderName)
    if (!(await this.hasManifestFile(extDir))) {
      const missingError = 'No se encontraron los archivos de la extensión en disco.'
      record.enabled = false
      this.loadErrorByExtKey.set(key, missingError)
      await this.deps.storage.saveProfileExtensions(profileId, records)
      return {
        ok: false,
        extension: this.toInstalledState(profileId, record),
        error: missingError
      }
    }

    if (!this.runtimeIdByExtKey.has(key)) {
      this.runtime?.ensureInitialized(profileId, profileSession)
      try {
        const loaded = await profileSession.extensions.loadExtension(extDir, {
          allowFileAccess: false
        })
        this.runtimeIdByExtKey.set(key, loaded.id)
        this.loadErrorByExtKey.set(key, null)
      } catch (error) {
        const errorMessage = formatErrorMessage(error)
        record.enabled = false
        this.loadErrorByExtKey.set(key, errorMessage)
        await this.deps.storage.saveProfileExtensions(profileId, records)
        return {
          ok: false,
          extension: this.toInstalledState(profileId, record),
          error: `No se pudo activar la extensión: ${errorMessage}`
        }
      }
    }

    record.enabled = true
    await this.deps.storage.saveProfileExtensions(profileId, records)

    return {
      ok: true,
      extension: this.toInstalledState(profileId, record)
    }
  }

  public async setExtensionPinned(
    profileId: string,
    extensionId: string,
    isPinned: boolean
  ): Promise<ExtensionActionResult> {
    await this.ensureProfileExtensionsLoaded(profileId)

    const records = this.getOrCreateProfileRecords(profileId)
    const record = records.find((item) => item.id === extensionId)
    if (!record) {
      return { ok: false, error: 'No se encontró la extensión especificada.' }
    }

    record.isPinned = isPinned
    await this.deps.storage.saveProfileExtensions(profileId, records)

    return {
      ok: true,
      extension: this.toInstalledState(profileId, record)
    }
  }

  public async removeExtension(
    profileId: string,
    extensionId: string
  ): Promise<ExtensionActionResult> {
    await this.ensureProfileExtensionsLoaded(profileId)

    const records = this.getOrCreateProfileRecords(profileId)
    const index = records.findIndex((item) => item.id === extensionId)
    if (index === -1) {
      return { ok: false, error: 'No se encontró la extensión que intentas eliminar.' }
    }

    const [removed] = records.splice(index, 1)
    const key = makeExtensionKey(profileId, removed.id)
    const runtimeId = this.runtimeIdByExtKey.get(key)

    if (runtimeId) {
      try {
        const profileSession = this.deps.profileService.getSessionForProfile(profileId)
        profileSession.extensions.removeExtension(runtimeId)
      } catch {
        // Continuar con limpieza en disco aunque Chromium ya no la tenga cargada
      }
    }

    this.runtimeIdByExtKey.delete(key)
    this.loadErrorByExtKey.delete(key)

    await this.deps.storage.deleteProfileExtensionFolder(profileId, removed.folderName)
    await this.deps.storage.saveProfileExtensions(profileId, records)

    return { ok: true }
  }

  public unloadProfileExtensions(profileId: string): void {
    const records = this.recordsByProfile.get(profileId) ?? []
    let profileSession: Session | null = null
    try {
      profileSession = this.deps.profileService.getSessionForProfile(profileId)
    } catch {
      profileSession = null
    }

    for (const record of records) {
      const key = makeExtensionKey(profileId, record.id)
      const runtimeId = this.runtimeIdByExtKey.get(key)
      if (runtimeId && profileSession) {
        try {
          profileSession.extensions.removeExtension(runtimeId)
        } catch {
          // Ignorar errores de descarga durante eliminación de perfil
        }
      }
      this.runtimeIdByExtKey.delete(key)
      this.loadErrorByExtKey.delete(key)
    }

    this.recordsByProfile.delete(profileId)
    this.loadedProfiles.delete(profileId)
    this.runtime?.cleanupProfile(profileId)
  }

  public getExtensionForPopup(
    profileId: string,
    extensionId: string
  ): ExtensionPopupTarget | null {
    const profile = this.deps.profileService.getProfileById(profileId)
    if (!profile) {
      return null
    }
    const records = this.recordsByProfile.get(profileId) ?? []
    const record = records.find((item) => item.id === extensionId)
    if (!record) {
      return null
    }
    return {
      extension: this.toInstalledState(profileId, record),
      partition: profile.partition
    }
  }

  private async installFromSourceDir(
    profileId: string,
    sourceDir: string,
    source: ExtensionInstallSource,
    chromeExtensionId: string | null
  ): Promise<ExtensionActionResult> {
    const manifest = await readExtensionManifest(sourceDir)
    if (!manifest) {
      return {
        ok: false,
        error: 'La carpeta seleccionada no contiene un manifest.json de extensión válido.'
      }
    }

    const records = this.getOrCreateProfileRecords(profileId)
    const id = this.generateUniqueExtensionId(records)
    const folderName = id
    const extensionsDir = this.deps.storage.getProfileExtensionsDir(profileId)
    const targetDir = join(extensionsDir, folderName)

    try {
      await mkdir(extensionsDir, { recursive: true })
      await cp(sourceDir, targetDir, { recursive: true, dereference: false })

      if (!(await this.hasManifestFile(targetDir))) {
        throw new Error('No se encontró manifest.json tras copiar los archivos de la extensión.')
      }
    } catch (error) {
      await rm(targetDir, { recursive: true, force: true }).catch(() => {
        // Ignorar errores de limpieza
      })
      return {
        ok: false,
        error: `No se pudieron copiar los archivos de la extensión: ${formatErrorMessage(error)}`
      }
    }

    const profileSession = this.deps.profileService.getSessionForProfile(profileId)
    this.runtime?.ensureInitialized(profileId, profileSession)
    const key = makeExtensionKey(profileId, id)

    let runtimeId: string
    try {
      const loaded = await profileSession.extensions.loadExtension(targetDir, {
        allowFileAccess: false
      })
      runtimeId = loaded.id
    } catch (error) {
      await rm(targetDir, { recursive: true, force: true }).catch(() => {
        // Ignorar errores de limpieza
      })
      return {
        ok: false,
        error: `Chromium no pudo cargar esta extensión: ${formatErrorMessage(error)}`
      }
    }

    const record: PersistedExtensionRecord = {
      id,
      chromeExtensionId,
      folderName,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      manifestVersion: manifest.manifestVersion,
      iconDataUrl: manifest.iconDataUrl,
      popupPath: manifest.popupPath,
      optionsPath: manifest.optionsPath,
      enabled: true,
      isPinned: true,
      source,
      installedAt: Date.now(),
      compatibilityWarnings: manifest.compatibilityWarnings
    }

    records.push(record)
    this.runtimeIdByExtKey.set(key, runtimeId)
    this.loadErrorByExtKey.set(key, null)

    await this.deps.storage.saveProfileExtensions(profileId, records)

    return {
      ok: true,
      extension: this.toInstalledState(profileId, record)
    }
  }

  private async hasManifestFile(extDir: string): Promise<boolean> {
    try {
      const info = await stat(join(extDir, 'manifest.json'))
      return info.isFile()
    } catch {
      return false
    }
  }

  private getOrCreateProfileRecords(profileId: string): PersistedExtensionRecord[] {
    let records = this.recordsByProfile.get(profileId)
    if (!records) {
      records = []
      this.recordsByProfile.set(profileId, records)
    }
    return records
  }

  private generateUniqueExtensionId(existing: PersistedExtensionRecord[]): string {
    let candidate = `ext-${randomUUID().slice(0, 8)}`
    while (existing.some((item) => item.id === candidate)) {
      candidate = `ext-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }

  private toInstalledState(
    profileId: string,
    record: PersistedExtensionRecord
  ): InstalledExtensionState {
    const key = makeExtensionKey(profileId, record.id)
    return {
      id: record.id,
      runtimeId: this.runtimeIdByExtKey.get(key) ?? null,
      chromeExtensionId: record.chromeExtensionId,
      name: record.name,
      version: record.version,
      description: record.description,
      manifestVersion: record.manifestVersion,
      iconDataUrl: record.iconDataUrl,
      popupPath: record.popupPath,
      optionsPath: record.optionsPath,
      enabled: record.enabled,
      isPinned: record.isPinned,
      source: record.source,
      installedAt: record.installedAt,
      compatibilityWarnings: [...record.compatibilityWarnings],
      loadError: this.loadErrorByExtKey.get(key) ?? null
    }
  }
}
