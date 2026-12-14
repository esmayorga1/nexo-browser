import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import { INTERNAL_NEWTAB_URL, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '@shared/constants'
import type {
  BookmarkItem,
  DownloadItemState,
  HistoryEntry,
  PermissionRule,
  ProfileConfig,
  ProfileRecord,
  ToolsLibraryState
} from '@shared/types'
import { isAllowedRemoteUrl, isSafeNavigationTarget } from '@shared/url'
import {
  accentColorSchema,
  autoSuspendMinutesSchema,
  bookmarkFolderSchema,
  bookmarkTitleSchema,
  chromeExtensionIdSchema,
  entityIdSchema,
  extensionIdSchema,
  favoritesListSchema,
  groupIdSchema,
  groupNameSchema,
  managedPermissionSchema,
  permissionDecisionSchema,
  profileIdSchema,
  profileNameSchema,
  quickLinksListSchema,
  searchEngineIdSchema,
  sidePanelWidthSchema,
  tabIdSchema,
  themeModeSchema,
  toolCategoryNameSchema,
  toolDescriptionSchema,
  toolNameSchema,
  workspaceIconSchema,
  workspaceIdSchema,
  workspaceNameSchema
} from '@shared/validation'
import type {
  AppStateStoragePort,
  PersistedAppState,
  PersistedExtensionRecord,
  PersistedProfileSession,
  PersistedTabRecord,
  ProfileStoragePort
} from './StoragePort'

const DEFAULT_NEWTAB_TITLE = 'Nueva pestaña'

const persistedAppStateSchema = z.object({
  activeProfileId: profileIdSchema,
  isSidebarOpen: z.boolean(),
  sidebarWidth: z.number().finite().min(SIDEBAR_MIN_WIDTH).max(SIDEBAR_MAX_WIDTH)
})

const profileRecordSchema = z.object({
  id: profileIdSchema,
  name: profileNameSchema,
  partition: z.string().regex(/^persist:profile-[a-z0-9][a-z0-9_-]{0,63}$/),
  accentColor: accentColorSchema,
  createdAt: z.number().finite().nonnegative()
})

const profilesFileSchema = z.object({
  profiles: z.array(profileRecordSchema)
})

const profileConfigSchema = z.object({
  theme: themeModeSchema,
  searchEngineId: searchEngineIdSchema,
  autoSuspendMinutes: autoSuspendMinutesSchema.optional(),
  sidePanelUrl: z.string().max(4096).optional(),
  sidePanelWidth: sidePanelWidthSchema.optional(),
  quickLinks: quickLinksListSchema.optional(),
  favorites: favoritesListSchema.optional()
})

const persistedWorkspaceRecordSchema = z.object({
  id: workspaceIdSchema,
  name: workspaceNameSchema,
  color: accentColorSchema,
  icon: workspaceIconSchema,
  activeTabId: tabIdSchema.nullable(),
  createdAt: z.number().finite().nonnegative()
})

const persistedTabGroupRecordSchema = z.object({
  id: groupIdSchema,
  workspaceId: workspaceIdSchema,
  name: groupNameSchema,
  color: accentColorSchema,
  isCollapsed: z.boolean(),
  isHidden: z.boolean().optional(),
  order: z.number().int().min(0),
  createdAt: z.number().finite().nonnegative()
})

const persistedTabRecordSchema = z.object({
  id: tabIdSchema,
  workspaceId: workspaceIdSchema,
  groupId: groupIdSchema.nullable(),
  title: z.string().max(512),
  url: z.string().max(4096),
  favicon: z.string().max(4096).nullable(),
  isPinned: z.boolean(),
  order: z.number().int().min(0),
  createdAt: z.number().finite().nonnegative()
})

const persistedProfileSessionSchema = z.object({
  activeWorkspaceId: workspaceIdSchema,
  workspaces: z.array(persistedWorkspaceRecordSchema),
  groups: z.array(persistedTabGroupRecordSchema),
  tabs: z.array(persistedTabRecordSchema)
})

const persistedExtensionRecordSchema = z.object({
  id: extensionIdSchema,
  chromeExtensionId: chromeExtensionIdSchema.nullable(),
  folderName: extensionIdSchema,
  name: z.string().min(1).max(200),
  version: z.string().min(1).max(64),
  description: z.string().max(1000),
  manifestVersion: z.number().int().min(2).max(3),
  iconDataUrl: z.string().max(400_000).nullable(),
  popupPath: z.string().max(512).nullable(),
  optionsPath: z.string().max(512).nullable(),
  enabled: z.boolean(),
  isPinned: z.boolean(),
  source: z.enum(['chrome-import', 'local-folder']),
  installedAt: z.number().finite().nonnegative(),
  compatibilityWarnings: z.array(z.string().max(300))
})

const profileExtensionsFileSchema = z.object({
  extensions: z.array(persistedExtensionRecordSchema)
})

const historyEntrySchema = z.object({
  id: entityIdSchema,
  url: z.string().min(1).max(4096),
  title: z.string().max(512),
  favicon: z.string().max(4096).nullable(),
  visitedAt: z.number().finite().nonnegative(),
  visitCount: z.number().int().min(1)
})

const profileHistoryFileSchema = z.object({
  entries: z.array(historyEntrySchema)
})

const bookmarkItemSchema = z.object({
  id: entityIdSchema,
  title: bookmarkTitleSchema,
  url: z.string().min(1).max(4096),
  favicon: z.string().max(4096).nullable(),
  folder: bookmarkFolderSchema,
  createdAt: z.number().finite().nonnegative()
})

const profileBookmarksFileSchema = z.object({
  bookmarks: z.array(bookmarkItemSchema)
})

const toolCategorySchema = z.object({
  id: entityIdSchema,
  name: toolCategoryNameSchema,
  color: accentColorSchema,
  order: z.number().int().min(0),
  createdAt: z.number().finite().nonnegative()
})

const toolItemSchema = z.object({
  id: entityIdSchema,
  name: toolNameSchema,
  url: z.string().min(1).max(4096),
  description: toolDescriptionSchema,
  categoryId: entityIdSchema,
  favicon: z.string().max(4096).nullable(),
  createdAt: z.number().finite().nonnegative(),
  updatedAt: z.number().finite().nonnegative()
})

const profileToolsFileSchema = z.object({
  categories: z.array(toolCategorySchema),
  items: z.array(toolItemSchema)
})

const permissionRuleSchema = z.object({
  id: entityIdSchema,
  origin: z.string().min(1).max(512),
  permission: managedPermissionSchema,
  decision: permissionDecisionSchema,
  updatedAt: z.number().finite().nonnegative()
})

const profilePermissionsFileSchema = z.object({
  rules: z.array(permissionRuleSchema)
})

const downloadItemStateSchema = z.object({
  id: entityIdSchema,
  fileName: z.string().min(1).max(255),
  url: z.string().max(4096),
  savePath: z.string().min(1).max(4096),
  mimeType: z.string().max(255),
  receivedBytes: z.number().finite().nonnegative(),
  totalBytes: z.number().finite().nonnegative(),
  state: z.enum(['progressing', 'completed', 'cancelled', 'interrupted']),
  isPaused: z.boolean(),
  startedAt: z.number().finite().nonnegative(),
  completedAt: z.number().finite().nonnegative().nullable()
})

const profileDownloadsFileSchema = z.object({
  downloads: z.array(downloadItemStateSchema)
})

/**
 * Adaptador de persistencia basado en archivos JSON atómicos y validación estricta con Zod.
 * Recibe el directorio base por inyección para ser 100% testeable sin depender de electron.app.
 */
export class FileStorageAdapter implements ProfileStoragePort, AppStateStoragePort {
  private readonly rootDir: string
  private readonly profilesRootDir: string
  private readonly appStateFilePath: string
  private readonly profilesFilePath: string

  constructor(baseDir: string) {
    this.rootDir = resolve(baseDir)
    this.profilesRootDir = resolve(this.rootDir, 'profiles')
    this.appStateFilePath = join(this.rootDir, 'app-state.json')
    this.profilesFilePath = join(this.rootDir, 'profiles.json')
  }

  public async loadAppState(): Promise<PersistedAppState | null> {
    const raw = await this.readJsonSafe(this.appStateFilePath)
    if (raw === null) {
      return null
    }
    const parsed = persistedAppStateSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  }

  public async saveAppState(state: PersistedAppState): Promise<void> {
    const validated = persistedAppStateSchema.parse(state)
    await this.writeJsonAtomic(this.appStateFilePath, validated)
  }

  public async listProfiles(): Promise<ProfileRecord[]> {
    const raw = await this.readJsonSafe(this.profilesFilePath)
    if (raw === null) {
      return []
    }
    const parsed = profilesFileSchema.safeParse(raw)
    return parsed.success ? parsed.data.profiles : []
  }

  public async saveProfiles(profiles: ProfileRecord[]): Promise<void> {
    const validated = profilesFileSchema.parse({ profiles })
    await this.writeJsonAtomic(this.profilesFilePath, validated)
  }

  public async loadProfileConfig(profileId: string): Promise<ProfileConfig | null> {
    const configPath = this.resolveProfileFilePath(profileId, 'config.json')
    const raw = await this.readJsonSafe(configPath)
    if (raw === null) {
      return null
    }
    const parsed = profileConfigSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  }

  public async saveProfileConfig(profileId: string, config: ProfileConfig): Promise<void> {
    const configPath = this.resolveProfileFilePath(profileId, 'config.json')
    const validated = profileConfigSchema.parse(config)
    await this.writeJsonAtomic(configPath, validated)
  }

  public async loadProfileSession(profileId: string): Promise<PersistedProfileSession | null> {
    const sessionPath = this.resolveProfileFilePath(profileId, 'session.json')
    const raw = await this.readJsonSafe(sessionPath)
    if (raw === null) {
      return null
    }
    const parsed = persistedProfileSessionSchema.safeParse(raw)
    if (!parsed.success) {
      return null
    }

    // Defensa en profundidad: sanitizar URLs y favicons restaurados desde disco
    const sanitizedTabs: PersistedTabRecord[] = parsed.data.tabs.map((tab) => {
      if (!isSafeNavigationTarget(tab.url)) {
        return {
          ...tab,
          url: INTERNAL_NEWTAB_URL,
          title: DEFAULT_NEWTAB_TITLE,
          favicon: null
        }
      }

      const safeFavicon =
        tab.favicon !== null && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null

      return {
        ...tab,
        favicon: safeFavicon
      }
    })

    return {
      ...parsed.data,
      tabs: sanitizedTabs
    }
  }

  public async saveProfileSession(
    profileId: string,
    sessionData: PersistedProfileSession
  ): Promise<void> {
    const sessionPath = this.resolveProfileFilePath(profileId, 'session.json')
    const validated = persistedProfileSessionSchema.parse(sessionData)
    await this.writeJsonAtomic(sessionPath, validated)
  }

  public async loadProfileExtensions(profileId: string): Promise<PersistedExtensionRecord[]> {
    const extensionsPath = this.resolveProfileFilePath(profileId, 'extensions.json')
    const raw = await this.readJsonSafe(extensionsPath)
    if (raw === null) {
      return []
    }
    const parsed = profileExtensionsFileSchema.safeParse(raw)
    return parsed.success ? parsed.data.extensions : []
  }

  public async saveProfileExtensions(
    profileId: string,
    extensions: PersistedExtensionRecord[]
  ): Promise<void> {
    const extensionsPath = this.resolveProfileFilePath(profileId, 'extensions.json')
    const validated = profileExtensionsFileSchema.parse({ extensions })
    await this.writeJsonAtomic(extensionsPath, validated)
  }

  public getProfileExtensionsDir(profileId: string): string {
    return join(this.resolveProfileDir(profileId), 'extensions')
  }

  public async deleteProfileExtensionFolder(profileId: string, folderName: string): Promise<void> {
    const safeFolder = extensionIdSchema.parse(folderName)
    const extensionsDir = resolve(this.getProfileExtensionsDir(profileId))
    const targetDir = resolve(extensionsDir, safeFolder)
    const rel = relative(extensionsDir, targetDir)

    if (!rel || rel.startsWith('..') || rel.includes('/') || rel.includes('\\')) {
      throw new Error('Ruta de carpeta de extensión inválida detectada (posible path traversal).')
    }

    await rm(targetDir, { recursive: true, force: true })
  }

  public async loadProfileHistory(profileId: string): Promise<HistoryEntry[]> {
    const historyPath = this.resolveProfileFilePath(profileId, 'history.json')
    const raw = await this.readJsonSafe(historyPath)
    if (raw === null) {
      return []
    }
    const parsed = profileHistoryFileSchema.safeParse(raw)
    if (!parsed.success) {
      return []
    }

    // Defensa en profundidad: descartar URLs que no sean http:/https: y sanitizar favicons
    return parsed.data.entries
      .filter((entry) => isAllowedRemoteUrl(entry.url))
      .map((entry) => ({
        ...entry,
        favicon: entry.favicon !== null && isAllowedRemoteUrl(entry.favicon) ? entry.favicon : null
      }))
  }

  public async saveProfileHistory(profileId: string, entries: HistoryEntry[]): Promise<void> {
    const historyPath = this.resolveProfileFilePath(profileId, 'history.json')
    const validated = profileHistoryFileSchema.parse({ entries })
    await this.writeJsonAtomic(historyPath, validated)
  }

  public async loadProfileBookmarks(profileId: string): Promise<BookmarkItem[]> {
    const bookmarksPath = this.resolveProfileFilePath(profileId, 'bookmarks.json')
    const raw = await this.readJsonSafe(bookmarksPath)
    if (raw === null) {
      return []
    }
    const parsed = profileBookmarksFileSchema.safeParse(raw)
    if (!parsed.success) {
      return []
    }

    // Defensa en profundidad: conservar solo URLs http:/https: y favicons seguros
    return parsed.data.bookmarks
      .filter((item) => isAllowedRemoteUrl(item.url))
      .map((item) => ({
        ...item,
        favicon: item.favicon !== null && isAllowedRemoteUrl(item.favicon) ? item.favicon : null
      }))
  }

  public async saveProfileBookmarks(
    profileId: string,
    bookmarks: BookmarkItem[]
  ): Promise<void> {
    const bookmarksPath = this.resolveProfileFilePath(profileId, 'bookmarks.json')
    const validated = profileBookmarksFileSchema.parse({ bookmarks })
    await this.writeJsonAtomic(bookmarksPath, validated)
  }

  public async loadProfileTools(profileId: string): Promise<ToolsLibraryState | null> {
    const toolsPath = this.resolveProfileFilePath(profileId, 'tools.json')
    const raw = await this.readJsonSafe(toolsPath)
    if (raw === null) {
      return null
    }
    const parsed = profileToolsFileSchema.safeParse(raw)
    if (!parsed.success) {
      return null
    }

    const validCategoryIds = new Set(parsed.data.categories.map((cat) => cat.id))
    const safeItems = parsed.data.items
      .filter((item) => isAllowedRemoteUrl(item.url) && validCategoryIds.has(item.categoryId))
      .map((item) => ({
        ...item,
        favicon: item.favicon !== null && isAllowedRemoteUrl(item.favicon) ? item.favicon : null
      }))

    return {
      categories: parsed.data.categories.map((cat) => ({ ...cat })),
      items: safeItems
    }
  }

  public async saveProfileTools(profileId: string, library: ToolsLibraryState): Promise<void> {
    const toolsPath = this.resolveProfileFilePath(profileId, 'tools.json')
    const validated = profileToolsFileSchema.parse(library)
    await this.writeJsonAtomic(toolsPath, validated)
  }

  public async loadProfilePermissions(profileId: string): Promise<PermissionRule[]> {
    const permissionsPath = this.resolveProfileFilePath(profileId, 'permissions.json')
    const raw = await this.readJsonSafe(permissionsPath)
    if (raw === null) {
      return []
    }
    const parsed = profilePermissionsFileSchema.safeParse(raw)
    if (!parsed.success) {
      return []
    }

    return parsed.data.rules.filter((rule) => isAllowedRemoteUrl(rule.origin))
  }

  public async saveProfilePermissions(
    profileId: string,
    rules: PermissionRule[]
  ): Promise<void> {
    const permissionsPath = this.resolveProfileFilePath(profileId, 'permissions.json')
    const validated = profilePermissionsFileSchema.parse({ rules })
    await this.writeJsonAtomic(permissionsPath, validated)
  }

  public async loadProfileDownloads(profileId: string): Promise<DownloadItemState[]> {
    const downloadsPath = this.resolveProfileFilePath(profileId, 'downloads.json')
    const raw = await this.readJsonSafe(downloadsPath)
    if (raw === null) {
      return []
    }
    const parsed = profileDownloadsFileSchema.safeParse(raw)
    return parsed.success ? parsed.data.downloads : []
  }

  public async saveProfileDownloads(
    profileId: string,
    downloads: DownloadItemState[]
  ): Promise<void> {
    const downloadsPath = this.resolveProfileFilePath(profileId, 'downloads.json')
    const validated = profileDownloadsFileSchema.parse({ downloads })
    await this.writeJsonAtomic(downloadsPath, validated)
  }

  public async deleteProfileData(profileId: string): Promise<void> {
    const profileDir = this.resolveProfileDir(profileId)
    await rm(profileDir, { recursive: true, force: true })
  }

  private resolveProfileDir(profileId: string): string {
    // Validación estricta del identificador antes de construir cualquier ruta en disco
    const safeId = profileIdSchema.parse(profileId)
    const resolvedDir = resolve(this.profilesRootDir, safeId)
    const rel = relative(this.profilesRootDir, resolvedDir)

    if (!rel || rel.startsWith('..') || rel.includes('/') || rel.includes('\\')) {
      throw new Error('Ruta de perfil inválida detectada (posible path traversal).')
    }

    return resolvedDir
  }

  private resolveProfileFilePath(profileId: string, fileName: string): string {
    return join(this.resolveProfileDir(profileId), fileName)
  }

  private async readJsonSafe(filePath: string): Promise<unknown | null> {
    try {
      const content = await readFile(filePath, 'utf8')
      return JSON.parse(content) as unknown
    } catch {
      return null
    }
  }

  private async writeJsonAtomic(filePath: string, payload: unknown): Promise<void> {
    const parentDir = dirname(filePath)
    await mkdir(parentDir, { recursive: true })

    const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
    const serialized = `${JSON.stringify(payload, null, 2)}\n`

    try {
      await writeFile(tempPath, serialized, 'utf8')
      await rename(tempPath, filePath)
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => {
        // Ignorar errores al limpiar archivo temporal huérfano
      })
      throw error
    }
  }
}
