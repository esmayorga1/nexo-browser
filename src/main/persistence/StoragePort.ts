import type {
  BookmarkItem,
  DownloadItemState,
  ExtensionInstallSource,
  HistoryEntry,
  PermissionRule,
  ProfileConfig,
  ProfileRecord,
  ToolsLibraryState,
  WorkspaceIconId
} from '@shared/types'

/**
 * Estado global persistible de la aplicación (independiente del perfil).
 */
export interface PersistedAppState {
  activeProfileId: string
  isSidebarOpen: boolean
  sidebarWidth: number
}

export interface PersistedWorkspaceRecord {
  id: string
  name: string
  color: string
  icon: WorkspaceIconId
  activeTabId: string | null
  createdAt: number
}

export interface PersistedTabGroupRecord {
  id: string
  workspaceId: string
  name: string
  color: string
  isCollapsed: boolean
  isHidden?: boolean
  order: number
  createdAt: number
}

export interface PersistedTabRecord {
  id: string
  workspaceId: string
  groupId: string | null
  title: string
  url: string
  favicon: string | null
  isPinned: boolean
  order: number
  createdAt: number
}

export interface PersistedProfileSession {
  activeWorkspaceId: string
  workspaces: PersistedWorkspaceRecord[]
  groups: PersistedTabGroupRecord[]
  tabs: PersistedTabRecord[]
}

export interface PersistedExtensionRecord {
  id: string
  chromeExtensionId: string | null
  folderName: string
  name: string
  version: string
  description: string
  manifestVersion: number
  iconDataUrl: string | null
  popupPath: string | null
  optionsPath: string | null
  enabled: boolean
  isPinned: boolean
  source: ExtensionInstallSource
  installedAt: number
  compatibilityWarnings: string[]
}

/**
 * Puerto de persistencia para perfiles, su configuración, sesiones, extensiones,
 * historial, favoritos, permisos y descargas por perfil.
 */
export interface ProfileStoragePort {
  listProfiles(): Promise<ProfileRecord[]>
  saveProfiles(profiles: ProfileRecord[]): Promise<void>
  loadProfileConfig(profileId: string): Promise<ProfileConfig | null>
  saveProfileConfig(profileId: string, config: ProfileConfig): Promise<void>
  loadProfileSession(profileId: string): Promise<PersistedProfileSession | null>
  saveProfileSession(profileId: string, session: PersistedProfileSession): Promise<void>
  loadProfileExtensions(profileId: string): Promise<PersistedExtensionRecord[]>
  saveProfileExtensions(profileId: string, extensions: PersistedExtensionRecord[]): Promise<void>
  getProfileExtensionsDir(profileId: string): string
  deleteProfileExtensionFolder(profileId: string, folderName: string): Promise<void>
  loadProfileHistory(profileId: string): Promise<HistoryEntry[]>
  saveProfileHistory(profileId: string, entries: HistoryEntry[]): Promise<void>
  loadProfileBookmarks(profileId: string): Promise<BookmarkItem[]>
  saveProfileBookmarks(profileId: string, bookmarks: BookmarkItem[]): Promise<void>
  loadProfileTools(profileId: string): Promise<ToolsLibraryState | null>
  saveProfileTools(profileId: string, library: ToolsLibraryState): Promise<void>
  loadProfilePermissions(profileId: string): Promise<PermissionRule[]>
  saveProfilePermissions(profileId: string, rules: PermissionRule[]): Promise<void>
  loadProfileDownloads(profileId: string): Promise<DownloadItemState[]>
  saveProfileDownloads(profileId: string, downloads: DownloadItemState[]): Promise<void>
  deleteProfileData(profileId: string): Promise<void>
}

/**
 * Puerto de persistencia para el estado global de la aplicación.
 */
export interface AppStateStoragePort {
  loadAppState(): Promise<PersistedAppState | null>
  saveAppState(state: PersistedAppState): Promise<void>
}
