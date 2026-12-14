import type { FavoriteShortcut } from './favorites'
export type { FavoriteShortcut } from './favorites'

export type ThemeMode = 'light' | 'dark'
export type SearchEngineId = 'google' | 'duckduckgo' | 'bing'
export type ExtensionInstallSource = 'chrome-import' | 'local-folder'
export type ManagedPermissionType =
  | 'media'
  | 'geolocation'
  | 'notifications'
  | 'clipboard-read'
  | 'fullscreen'
export type PermissionDecision = 'allow' | 'deny'
export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted'
export type BrowserHubTab =
  | 'history'
  | 'bookmarks'
  | 'tools'
  | 'downloads'
  | 'permissions'
  | 'performance'
  | 'shortcuts'
export type WorkspaceIconId =
  | 'layers'
  | 'briefcase'
  | 'code'
  | 'book'
  | 'compass'
  | 'sparkles'
  | 'home'
  | 'rocket'

export interface TabErrorInfo {
  errorCode: number
  errorDescription: string
  validatedURL: string
}

export interface TabState {
  id: string
  profileId: string
  workspaceId: string
  groupId: string | null
  title: string
  url: string
  favicon: string | null
  isLoading: boolean
  canGoBack: boolean
  canGoForward: boolean
  isInternal: boolean
  isPinned: boolean
  favoriteId?: string | null
  isSuspended: boolean
  lastActiveAt: number
  order: number
  loadError: TabErrorInfo | null
  createdAt: number
}

export interface TabGroupState {
  id: string
  profileId: string
  workspaceId: string
  name: string
  color: string
  isCollapsed: boolean
  isHidden: boolean
  order: number
  createdAt: number
}

export interface WorkspaceSummary {
  id: string
  name: string
  profileId: string
  color: string
  icon: WorkspaceIconId
  tabCount: number
  createdAt: number
}

export interface QuickLinkItem {
  id: string
  name: string
  description: string
  url: string
  color: string
  favicon: string | null
}

export interface ProfileConfig {
  theme: ThemeMode
  searchEngineId: SearchEngineId
  autoSuspendMinutes?: number
  sidePanelUrl?: string
  sidePanelWidth?: number
  quickLinks?: QuickLinkItem[]
  favorites?: FavoriteShortcut[]
}

export interface AddFavoritePayload {
  title: string
  url: string
  favicon?: string | null
  color?: string
  workspaceId?: string
}

export interface UpdateFavoritePayload {
  favoriteId: string
  title?: string
  url?: string
  favicon?: string | null
  color?: string
}

export interface ReorderFavoritePayload {
  draggedFavoriteId: string
  targetFavoriteId: string
  position: 'before' | 'after'
}

export interface OpenFavoritePayload {
  favoriteId: string
  forceNewTab?: boolean
}

export interface FavoriteActionResult {
  ok: boolean
  favorite?: FavoriteShortcut
  error?: string
}

export interface ProfileRecord {
  id: string
  name: string
  partition: string
  accentColor: string
  createdAt: number
}

export interface ProfileSummary extends ProfileRecord {
  theme: ThemeMode
  searchEngineId: SearchEngineId
  tabCount: number
}

export interface InstalledExtensionState {
  id: string
  runtimeId: string | null
  chromeExtensionId: string | null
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
  loadError: string | null
}

export interface ChromeDetectedExtension {
  chromeExtensionId: string
  name: string
  version: string
  description: string
  manifestVersion: number
  iconDataUrl: string | null
  popupPath: string | null
  alreadyInstalled: boolean
  compatibilityWarnings: string[]
}

export interface ChromeDetectedProfile {
  directoryName: string
  displayName: string
  accountEmail: string | null
  extensions: ChromeDetectedExtension[]
}

export interface ChromeDiscoveryResult {
  found: boolean
  chromeUserDataDir: string
  profiles: ChromeDetectedProfile[]
  error?: string
}

export interface ImportChromeExtensionPayload {
  chromeProfileDir: string
  chromeExtensionId: string
}

export interface ToggleExtensionFlagPayload {
  extensionId: string
  value: boolean
}

export interface OpenExtensionPopupPayload {
  extensionId: string
  anchorRect: ViewportBounds
}

export interface ExtensionActionResult {
  ok: boolean
  extension?: InstalledExtensionState
  error?: string
}

export interface HistoryEntry {
  id: string
  url: string
  title: string
  favicon: string | null
  visitedAt: number
  visitCount: number
}

export interface HistoryQueryPayload {
  query?: string
  limit?: number
}

export interface BookmarkItem {
  id: string
  title: string
  url: string
  favicon: string | null
  folder: string
  createdAt: number
}

export interface AddBookmarkPayload {
  title: string
  url: string
  favicon?: string | null
  folder?: string
}

export interface UpdateBookmarkPayload {
  bookmarkId: string
  title?: string
  folder?: string
}

export interface ToggleBookmarkPayload {
  url: string
  title: string
  favicon?: string | null
}

export interface BookmarkActionResult {
  ok: boolean
  bookmark?: BookmarkItem
  removed?: boolean
  error?: string
}

export interface ToolCategory {
  id: string
  name: string
  color: string
  order: number
  createdAt: number
}

export interface ToolItem {
  id: string
  name: string
  url: string
  description: string
  categoryId: string
  favicon: string | null
  createdAt: number
  updatedAt: number
}

export interface ToolsLibraryState {
  categories: ToolCategory[]
  items: ToolItem[]
}

export interface CreateToolCategoryPayload {
  name: string
  color?: string
}

export interface UpdateToolCategoryPayload {
  categoryId: string
  name?: string
  color?: string
}

export interface ReorderToolCategoryPayload {
  draggedCategoryId: string
  targetCategoryId: string
  position: 'before' | 'after'
}

export interface ToolCategoryActionResult {
  ok: boolean
  category?: ToolCategory
  error?: string
}

export interface AddToolPayload {
  name: string
  url: string
  description?: string
  categoryId: string
  favicon?: string | null
}

export interface UpdateToolPayload {
  toolId: string
  name?: string
  url?: string
  description?: string
  categoryId?: string
  favicon?: string | null
}

export interface ReorderToolPayload {
  draggedToolId: string
  targetToolId: string
  position: 'before' | 'after'
}

export interface ToolActionResult {
  ok: boolean
  tool?: ToolItem
  error?: string
}

export interface ToolsExportResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  exportedToolsCount?: number
  exportedCategoriesCount?: number
  error?: string
}

export interface ToolsImportResult {
  ok: boolean
  canceled?: boolean
  importedToolsCount?: number
  createdCategoriesCount?: number
  skippedDuplicatesCount?: number
  skippedInvalidCount?: number
  error?: string
}

export interface FullBackupExportResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  workspacesCount?: number
  hiddenCollectionsCount?: number
  toolsCount?: number
  error?: string
}

export interface FullBackupImportResult {
  ok: boolean
  canceled?: boolean
  workspacesCount?: number
  groupsCount?: number
  tabsCount?: number
  importedToolsCount?: number
  error?: string
}

export interface DownloadItemState {
  id: string
  fileName: string
  url: string
  savePath: string
  mimeType: string
  receivedBytes: number
  totalBytes: number
  state: DownloadState
  isPaused: boolean
  startedAt: number
  completedAt: number | null
}

export interface DownloadActionResult {
  ok: boolean
  error?: string
}

export interface PermissionRule {
  id: string
  origin: string
  permission: ManagedPermissionType
  decision: PermissionDecision
  updatedAt: number
}

export interface PendingPermissionRequest {
  requestId: string
  profileId: string
  origin: string
  permission: ManagedPermissionType
  requestedAt: number
}

export interface RespondPermissionPayload {
  requestId: string
  decision: PermissionDecision
  remember: boolean
}

export interface SetPermissionRulePayload {
  origin: string
  permission: ManagedPermissionType
  decision: PermissionDecision
}

export interface CreateProfilePayload {
  name: string
  accentColor?: string
  theme?: ThemeMode
  searchEngineId?: SearchEngineId
}

export interface UpdateProfilePayload {
  profileId: string
  name?: string
  accentColor?: string
  theme?: ThemeMode
  searchEngineId?: SearchEngineId
}

export interface ProfileActionResult {
  ok: boolean
  profile?: ProfileSummary
  error?: string
}

export interface CreateWorkspacePayload {
  name: string
  color?: string
  icon?: WorkspaceIconId
}

export interface UpdateWorkspacePayload {
  workspaceId: string
  name?: string
  color?: string
  icon?: WorkspaceIconId
}

export interface WorkspaceActionResult {
  ok: boolean
  workspace?: WorkspaceSummary
  error?: string
}

export interface CreateTabGroupPayload {
  name: string
  color?: string
  tabId?: string
}

export interface UpdateTabGroupPayload {
  groupId: string
  name?: string
  color?: string
  isCollapsed?: boolean
  isHidden?: boolean
}

export interface DeleteTabGroupPayload {
  groupId: string
  closeTabs?: boolean
}

export interface TabGroupActionResult {
  ok: boolean
  group?: TabGroupState
  error?: string
}

export interface MoveTabPayload {
  tabId: string
  targetPinned?: boolean
  targetGroupId?: string | null
  targetIndex?: number
  favoriteId?: string | null
}

export interface TabSwitcherItem {
  id: string
  title: string
  url: string
  favicon: string | null
  thumbnailDataUrl: string | null
  groupName: string | null
  groupColor: string | null
  isPinned: boolean
  isInternal: boolean
  isPendingRestore: boolean
}

export interface TabSwitcherState {
  isOpen: boolean
  items: TabSwitcherItem[]
  selectedIndex: number
  columns: number
  backdropDataUrl: string | null
}

export interface MemoryStats {
  liveViewsCount: number
  suspendedCount: number
  totalTabsCount: number
  autoSuspendMinutes: number
}

export interface SidePanelState {
  isOpen: boolean
  url: string
  title: string
  isLoading: boolean
  canGoBack: boolean
  width: number
}

export interface SuspendInactivePayload {
  includeHiddenGroupsOnly?: boolean
}

export interface SuspendInactiveResult {
  suspendedCount: number
}

export interface ClearBrowsingDataPayload {
  cache: boolean
  cookies: boolean
  siteStorage: boolean
  history: boolean
}

export interface ClearBrowsingDataResult {
  ok: boolean
  clearedCacheBytes: number
  error?: string
}

export interface SidePanelNavigatePayload {
  input: string
}

export interface BrowserSnapshot {
  tabs: TabState[]
  groups: TabGroupState[]
  extensions: InstalledExtensionState[]
  bookmarks: BookmarkItem[]
  tools: ToolsLibraryState
  downloads: DownloadItemState[]
  permissions: PermissionRule[]
  pendingPermission: PendingPermissionRequest | null
  memoryStats: MemoryStats
  sidePanel: SidePanelState
  activeTabId: string | null
  activeProfile: ProfileSummary
  profiles: ProfileSummary[]
  activeWorkspace: WorkspaceSummary
  workspaces: WorkspaceSummary[]
  theme: ThemeMode
  searchEngineId: SearchEngineId
  quickLinks: QuickLinkItem[]
  favorites: FavoriteShortcut[]
  isSidebarOpen: boolean
  sidebarWidth: number
}

export interface ViewportBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface NavigationResult {
  ok: boolean
  normalizedUrl?: string
  error?: string
}

export interface BrowserCommandEvent {
  type:
    | 'focus-address-bar'
    | 'toggle-sidebar'
    | 'open-hub'
    | 'toggle-bookmark'
    | 'open-command-palette'
    | 'toggle-side-panel'
    | 'open-save-tool'
  hubTab?: BrowserHubTab
}

export interface CreateTabPayload {
  url?: string
  activate?: boolean
  groupId?: string | null
  isPinned?: boolean
}

export interface NavigateTabPayload {
  tabId?: string
  input: string
}

export interface SidebarUpdatePayload {
  isOpen: boolean
  width: number
}

export interface NexoBridgeAPI {
  getState(): Promise<BrowserSnapshot>
  createTab(payload?: CreateTabPayload): Promise<TabState>
  closeTab(tabId: string): Promise<void>
  activateTab(tabId: string): Promise<void>
  navigateTab(payload: NavigateTabPayload): Promise<NavigationResult>
  goBack(tabId: string): Promise<void>
  goForward(tabId: string): Promise<void>
  reloadTab(tabId: string): Promise<void>
  stopTab(tabId: string): Promise<void>
  togglePinTab(tabId: string): Promise<void>
  moveTab(payload: MoveTabPayload): Promise<void>
  reopenClosedTab(): Promise<TabState | null>
  suspendTab(tabId: string): Promise<boolean>
  suspendInactiveTabs(payload?: SuspendInactivePayload): Promise<SuspendInactiveResult>
  toggleActiveTabDevTools(focusConsole?: boolean): Promise<void>
  setAutoSuspendMinutes(minutes: number): Promise<void>
  getCacheSize(): Promise<number>
  clearBrowsingData(payload: ClearBrowsingDataPayload): Promise<ClearBrowsingDataResult>
  toggleSidePanel(open?: boolean): Promise<void>
  navigateSidePanel(payload: SidePanelNavigatePayload): Promise<NavigationResult>
  setSidePanelWidth(width: number): Promise<void>
  setSidePanelBounds(bounds: ViewportBounds): Promise<void>
  sidePanelGoBack(): Promise<void>
  sidePanelReload(): Promise<void>
  sidePanelOpenInTab(): Promise<void>
  selectTabSwitcherItem(tabId: string): Promise<void>
  commitTabSwitcher(): Promise<void>
  cancelTabSwitcher(): Promise<void>
  closeTabFromSwitcher(tabId: string): Promise<void>
  createGroup(payload: CreateTabGroupPayload): Promise<TabGroupActionResult>
  updateGroup(payload: UpdateTabGroupPayload): Promise<TabGroupActionResult>
  toggleGroupCollapse(groupId: string): Promise<void>
  deleteGroup(payload: DeleteTabGroupPayload): Promise<TabGroupActionResult>
  createWorkspace(payload: CreateWorkspacePayload): Promise<WorkspaceActionResult>
  updateWorkspace(payload: UpdateWorkspacePayload): Promise<WorkspaceActionResult>
  deleteWorkspace(workspaceId: string): Promise<WorkspaceActionResult>
  switchWorkspace(workspaceId: string): Promise<WorkspaceActionResult>
  setViewportBounds(bounds: ViewportBounds): Promise<void>
  setTheme(theme: ThemeMode): Promise<void>
  setSidebar(payload: SidebarUpdatePayload): Promise<void>
  setOverlayVisible(visible: boolean): Promise<void>
  setQuickLinks(quickLinks: QuickLinkItem[]): Promise<void>
  addFavorite(payload: AddFavoritePayload): Promise<FavoriteActionResult>
  updateFavorite(payload: UpdateFavoritePayload): Promise<FavoriteActionResult>
  removeFavorite(favoriteId: string): Promise<FavoriteActionResult>
  reorderFavorite(payload: ReorderFavoritePayload): Promise<FavoriteActionResult>
  openFavorite(payload: OpenFavoritePayload): Promise<void>
  createProfile(payload: CreateProfilePayload): Promise<ProfileActionResult>
  updateProfile(payload: UpdateProfilePayload): Promise<ProfileActionResult>
  deleteProfile(profileId: string): Promise<ProfileActionResult>
  switchProfile(profileId: string): Promise<ProfileActionResult>
  discoverChromeExtensions(): Promise<ChromeDiscoveryResult>
  importChromeExtension(payload: ImportChromeExtensionPayload): Promise<ExtensionActionResult>
  installExtensionFromFolder(): Promise<ExtensionActionResult>
  setExtensionEnabled(payload: ToggleExtensionFlagPayload): Promise<ExtensionActionResult>
  setExtensionPinned(payload: ToggleExtensionFlagPayload): Promise<ExtensionActionResult>
  removeExtension(extensionId: string): Promise<ExtensionActionResult>
  openExtensionPopup(payload: OpenExtensionPopupPayload): Promise<ExtensionActionResult>
  closeExtensionPopup(): Promise<void>
  listHistory(payload?: HistoryQueryPayload): Promise<HistoryEntry[]>
  deleteHistoryEntry(entryId: string): Promise<void>
  clearHistory(): Promise<void>
  addBookmark(payload: AddBookmarkPayload): Promise<BookmarkActionResult>
  updateBookmark(payload: UpdateBookmarkPayload): Promise<BookmarkActionResult>
  removeBookmark(bookmarkId: string): Promise<BookmarkActionResult>
  toggleBookmarkUrl(payload: ToggleBookmarkPayload): Promise<BookmarkActionResult>
  createToolCategory(payload: CreateToolCategoryPayload): Promise<ToolCategoryActionResult>
  updateToolCategory(payload: UpdateToolCategoryPayload): Promise<ToolCategoryActionResult>
  deleteToolCategory(categoryId: string): Promise<ToolCategoryActionResult>
  reorderToolCategory(payload: ReorderToolCategoryPayload): Promise<ToolCategoryActionResult>
  addTool(payload: AddToolPayload): Promise<ToolActionResult>
  updateTool(payload: UpdateToolPayload): Promise<ToolActionResult>
  removeTool(toolId: string): Promise<ToolActionResult>
  reorderTool(payload: ReorderToolPayload): Promise<ToolActionResult>
  exportToolsLibrary(): Promise<ToolsExportResult>
  importToolsLibrary(): Promise<ToolsImportResult>
  exportFullBackup(): Promise<FullBackupExportResult>
  importFullBackup(): Promise<FullBackupImportResult>
  pauseDownload(downloadId: string): Promise<DownloadActionResult>
  resumeDownload(downloadId: string): Promise<DownloadActionResult>
  cancelDownload(downloadId: string): Promise<DownloadActionResult>
  openDownloadFile(downloadId: string): Promise<DownloadActionResult>
  showDownloadInFolder(downloadId: string): Promise<DownloadActionResult>
  clearCompletedDownloads(): Promise<void>
  respondPermission(payload: RespondPermissionPayload): Promise<void>
  setPermissionRule(payload: SetPermissionRulePayload): Promise<void>
  removePermissionRule(ruleId: string): Promise<void>
  onStateUpdated(listener: (snapshot: BrowserSnapshot) => void): () => void
  onCommand(listener: (command: BrowserCommandEvent) => void): () => void
  onTabSwitcherUpdated(listener: (state: TabSwitcherState) => void): () => void
}
