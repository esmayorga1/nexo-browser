import type {
  FavoriteShortcut,
  ThemeMode,
  ToolCategory,
  ToolItem,
  ToolsLibraryState
} from '@shared/types'

export type ChromeGroupColor =
  | 'blue'
  | 'green'
  | 'purple'
  | 'orange'
  | 'red'
  | 'cyan'
  | 'pink'
  | 'grey'
  | 'yellow'

export type ExtensionPanelSection = 'tabs' | 'tools'

export interface SavedTabSnapshot {
  title: string
  url: string
  favicon: string | null
  groupName?: string | null
  groupColor?: ChromeGroupColor | null
  favoriteId?: string | null
}

export interface HiddenCollectionRecord {
  id: string
  workspaceId: string
  name: string
  color: ChromeGroupColor
  tabs: SavedTabSnapshot[]
  hiddenAt: number
}

export interface ExtensionWorkspaceRecord {
  id: string
  name: string
  color: string
  savedTabs: SavedTabSnapshot[]
  savedPinnedTabs?: SavedTabSnapshot[]
  createdAt: number
}

export interface ExtensionSettings {
  theme: ThemeMode
  autoSuspendMinutes: number
  autoRestoreSessionOnStartup?: boolean
  keepSessionsAcrossRestart?: boolean
}

export interface ActiveSessionBackup {
  workspaceId: string
  workspaceName: string
  savedAt: number
  activeTabUrl?: string | null
  pinnedTabs: SavedTabSnapshot[]
  tabs: SavedTabSnapshot[]
}

export interface PersistedNexoExtensionState {
  version: 1
  activeWorkspaceId: string
  workspaces: ExtensionWorkspaceRecord[]
  hiddenCollections: HiddenCollectionRecord[]
  favorites: FavoriteShortcut[]
  tools: ToolsLibraryState
  settings: ExtensionSettings
  lastSessionBackup?: ActiveSessionBackup | null
}

export interface LiveChromeTab {
  id: number
  index: number
  windowId: number
  title: string
  url: string
  favicon: string | null
  active: boolean
  pinned: boolean
  discarded: boolean
  audible: boolean
  groupId: number
  lastAccessed: number
}

export interface LiveChromeGroup {
  id: number
  windowId: number
  title: string
  color: ChromeGroupColor
  collapsed: boolean
}

export interface ExtensionMemorySummary {
  totalTabs: number
  activeInRam: number
  suspendedCount: number
  eligibleToSuspendCount: number
}

export type { FavoriteShortcut, ThemeMode, ToolCategory, ToolItem, ToolsLibraryState }

export const CHROME_GROUP_COLOR_HEX: Record<ChromeGroupColor, string> = {
  blue: '#2563eb',
  green: '#059669',
  purple: '#7c3aed',
  orange: '#d97706',
  red: '#dc2626',
  cyan: '#0891b2',
  pink: '#db2777',
  grey: '#64748b',
  yellow: '#ca8a04'
}

export const CHROME_GROUP_COLORS: readonly ChromeGroupColor[] = [
  'blue',
  'green',
  'purple',
  'orange',
  'red',
  'cyan',
  'pink',
  'grey'
]
