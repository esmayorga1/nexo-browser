import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC_EVENTS, IPC_INVOKE } from '@shared/ipc-channels'
import type {
  AddBookmarkPayload,
  AddFavoritePayload,
  AddToolPayload,
  BookmarkActionResult,
  BrowserCommandEvent,
  BrowserSnapshot,
  ChromeDiscoveryResult,
  ClearBrowsingDataPayload,
  ClearBrowsingDataResult,
  CreateProfilePayload,
  CreateTabGroupPayload,
  CreateTabPayload,
  CreateToolCategoryPayload,
  CreateWorkspacePayload,
  DeleteTabGroupPayload,
  DownloadActionResult,
  ExtensionActionResult,
  FavoriteActionResult,
  HistoryEntry,
  HistoryQueryPayload,
  ImportChromeExtensionPayload,
  MoveTabPayload,
  NavigateTabPayload,
  NavigationResult,
  NexoBridgeAPI,
  OpenExtensionPopupPayload,
  OpenFavoritePayload,
  ProfileActionResult,
  QuickLinkItem,
  ReorderFavoritePayload,
  ReorderToolCategoryPayload,
  ReorderToolPayload,
  RespondPermissionPayload,
  SetPermissionRulePayload,
  SidePanelNavigatePayload,
  SidebarUpdatePayload,
  SuspendInactivePayload,
  SuspendInactiveResult,
  TabGroupActionResult,
  TabState,
  TabSwitcherState,
  ThemeMode,
  ToggleBookmarkPayload,
  ToggleExtensionFlagPayload,
  ToolActionResult,
  ToolCategoryActionResult,
  ToolsExportResult,
  ToolsImportResult,
  FullBackupExportResult,
  FullBackupImportResult,
  UpdateBookmarkPayload,
  UpdateFavoritePayload,
  UpdateProfilePayload,
  UpdateTabGroupPayload,
  UpdateToolCategoryPayload,
  UpdateToolPayload,
  UpdateWorkspacePayload,
  ViewportBounds,
  WorkspaceActionResult
} from '@shared/types'

/**
 * Puente seguro expuesto a la interfaz de usuario (renderer) mediante contextBridge.
 * Nunca se expone ipcRenderer directamente ni el objeto IpcRendererEvent.
 */
const api: NexoBridgeAPI = {
  getState: (): Promise<BrowserSnapshot> => ipcRenderer.invoke(IPC_INVOKE.BROWSER_GET_STATE),

  createTab: (payload?: CreateTabPayload): Promise<TabState> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_CREATE, payload),

  closeTab: (tabId: string): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.TAB_CLOSE, tabId),

  activateTab: (tabId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_ACTIVATE, tabId),

  navigateTab: (payload: NavigateTabPayload): Promise<NavigationResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_NAVIGATE, payload),

  goBack: (tabId: string): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.TAB_GO_BACK, tabId),

  goForward: (tabId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_GO_FORWARD, tabId),

  reloadTab: (tabId: string): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.TAB_RELOAD, tabId),

  stopTab: (tabId: string): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.TAB_STOP, tabId),

  togglePinTab: (tabId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_TOGGLE_PIN, tabId),

  moveTab: (payload: MoveTabPayload): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_MOVE, payload),

  reopenClosedTab: (): Promise<TabState | null> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_REOPEN_CLOSED),

  suspendTab: (tabId: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_SUSPEND, tabId),

  suspendInactiveTabs: (payload?: SuspendInactivePayload): Promise<SuspendInactiveResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_SUSPEND_INACTIVE, payload),

  toggleActiveTabDevTools: (focusConsole?: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_TOGGLE_DEVTOOLS, focusConsole),

  setAutoSuspendMinutes: (minutes: number): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.MEMORY_SET_AUTO_SUSPEND, minutes),

  getCacheSize: (): Promise<number> =>
    ipcRenderer.invoke(IPC_INVOKE.PRIVACY_GET_CACHE_SIZE),

  clearBrowsingData: (payload: ClearBrowsingDataPayload): Promise<ClearBrowsingDataResult> =>
    ipcRenderer.invoke(IPC_INVOKE.PRIVACY_CLEAR_DATA, payload),

  toggleSidePanel: (open?: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_TOGGLE, open),

  navigateSidePanel: (payload: SidePanelNavigatePayload): Promise<NavigationResult> =>
    ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_NAVIGATE, payload),

  setSidePanelWidth: (width: number): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_SET_WIDTH, width),

  setSidePanelBounds: (bounds: ViewportBounds): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_SET_BOUNDS, bounds),

  sidePanelGoBack: (): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_GO_BACK),

  sidePanelReload: (): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_RELOAD),

  sidePanelOpenInTab: (): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.SIDE_PANEL_OPEN_IN_TAB),

  selectTabSwitcherItem: (tabId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_SWITCHER_SELECT, tabId),

  commitTabSwitcher: (): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_SWITCHER_COMMIT),

  cancelTabSwitcher: (): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_SWITCHER_CANCEL),

  closeTabFromSwitcher: (tabId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.TAB_SWITCHER_CLOSE_TAB, tabId),

  createGroup: (payload: CreateTabGroupPayload): Promise<TabGroupActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.GROUP_CREATE, payload),

  updateGroup: (payload: UpdateTabGroupPayload): Promise<TabGroupActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.GROUP_UPDATE, payload),

  toggleGroupCollapse: (groupId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.GROUP_TOGGLE_COLLAPSE, groupId),

  deleteGroup: (payload: DeleteTabGroupPayload): Promise<TabGroupActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.GROUP_DELETE, payload),

  createWorkspace: (payload: CreateWorkspacePayload): Promise<WorkspaceActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.WORKSPACE_CREATE, payload),

  updateWorkspace: (payload: UpdateWorkspacePayload): Promise<WorkspaceActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.WORKSPACE_UPDATE, payload),

  deleteWorkspace: (workspaceId: string): Promise<WorkspaceActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.WORKSPACE_DELETE, workspaceId),

  switchWorkspace: (workspaceId: string): Promise<WorkspaceActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.WORKSPACE_SWITCH, workspaceId),

  setViewportBounds: (bounds: ViewportBounds): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.VIEWPORT_SET_BOUNDS, bounds),

  setTheme: (theme: ThemeMode): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.UI_SET_THEME, theme),

  setSidebar: (payload: SidebarUpdatePayload): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.UI_SET_SIDEBAR, payload),

  setOverlayVisible: (visible: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.UI_SET_OVERLAY_VISIBLE, visible),

  setQuickLinks: (quickLinks: QuickLinkItem[]): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.UI_SET_QUICK_LINKS, quickLinks),

  addFavorite: (payload: AddFavoritePayload): Promise<FavoriteActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.FAVORITE_ADD, payload),

  updateFavorite: (payload: UpdateFavoritePayload): Promise<FavoriteActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.FAVORITE_UPDATE, payload),

  removeFavorite: (favoriteId: string): Promise<FavoriteActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.FAVORITE_REMOVE, favoriteId),

  reorderFavorite: (payload: ReorderFavoritePayload): Promise<FavoriteActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.FAVORITE_REORDER, payload),

  openFavorite: (payload: OpenFavoritePayload): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.FAVORITE_OPEN, payload),

  createProfile: (payload: CreateProfilePayload): Promise<ProfileActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.PROFILE_CREATE, payload),

  updateProfile: (payload: UpdateProfilePayload): Promise<ProfileActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.PROFILE_UPDATE, payload),

  deleteProfile: (profileId: string): Promise<ProfileActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.PROFILE_DELETE, profileId),

  switchProfile: (profileId: string): Promise<ProfileActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.PROFILE_SWITCH, profileId),

  discoverChromeExtensions: (): Promise<ChromeDiscoveryResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_DISCOVER_CHROME),

  importChromeExtension: (payload: ImportChromeExtensionPayload): Promise<ExtensionActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_IMPORT_CHROME, payload),

  installExtensionFromFolder: (): Promise<ExtensionActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_INSTALL_FOLDER),

  setExtensionEnabled: (payload: ToggleExtensionFlagPayload): Promise<ExtensionActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_SET_ENABLED, payload),

  setExtensionPinned: (payload: ToggleExtensionFlagPayload): Promise<ExtensionActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_SET_PINNED, payload),

  removeExtension: (extensionId: string): Promise<ExtensionActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_REMOVE, extensionId),

  openExtensionPopup: (payload: OpenExtensionPopupPayload): Promise<ExtensionActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_OPEN_POPUP, payload),

  closeExtensionPopup: (): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.EXTENSIONS_CLOSE_POPUP),

  listHistory: (payload?: HistoryQueryPayload): Promise<HistoryEntry[]> =>
    ipcRenderer.invoke(IPC_INVOKE.HISTORY_LIST, payload),

  deleteHistoryEntry: (entryId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.HISTORY_DELETE_ENTRY, entryId),

  clearHistory: (): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.HISTORY_CLEAR),

  addBookmark: (payload: AddBookmarkPayload): Promise<BookmarkActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.BOOKMARK_ADD, payload),

  updateBookmark: (payload: UpdateBookmarkPayload): Promise<BookmarkActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.BOOKMARK_UPDATE, payload),

  removeBookmark: (bookmarkId: string): Promise<BookmarkActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.BOOKMARK_REMOVE, bookmarkId),

  toggleBookmarkUrl: (payload: ToggleBookmarkPayload): Promise<BookmarkActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.BOOKMARK_TOGGLE_URL, payload),

  createToolCategory: (payload: CreateToolCategoryPayload): Promise<ToolCategoryActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_CATEGORY_CREATE, payload),

  updateToolCategory: (payload: UpdateToolCategoryPayload): Promise<ToolCategoryActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_CATEGORY_UPDATE, payload),

  deleteToolCategory: (categoryId: string): Promise<ToolCategoryActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_CATEGORY_DELETE, categoryId),

  reorderToolCategory: (
    payload: ReorderToolCategoryPayload
  ): Promise<ToolCategoryActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_CATEGORY_REORDER, payload),

  addTool: (payload: AddToolPayload): Promise<ToolActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_ADD, payload),

  updateTool: (payload: UpdateToolPayload): Promise<ToolActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_UPDATE, payload),

  removeTool: (toolId: string): Promise<ToolActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_REMOVE, toolId),

  reorderTool: (payload: ReorderToolPayload): Promise<ToolActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_REORDER, payload),

  exportToolsLibrary: (): Promise<ToolsExportResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_EXPORT),

  importToolsLibrary: (): Promise<ToolsImportResult> =>
    ipcRenderer.invoke(IPC_INVOKE.TOOL_IMPORT),

  exportFullBackup: (): Promise<FullBackupExportResult> =>
    ipcRenderer.invoke(IPC_INVOKE.BACKUP_EXPORT_FULL),

  importFullBackup: (): Promise<FullBackupImportResult> =>
    ipcRenderer.invoke(IPC_INVOKE.BACKUP_IMPORT_FULL),

  pauseDownload: (downloadId: string): Promise<DownloadActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.DOWNLOAD_PAUSE, downloadId),

  resumeDownload: (downloadId: string): Promise<DownloadActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.DOWNLOAD_RESUME, downloadId),

  cancelDownload: (downloadId: string): Promise<DownloadActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.DOWNLOAD_CANCEL, downloadId),

  openDownloadFile: (downloadId: string): Promise<DownloadActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.DOWNLOAD_OPEN_FILE, downloadId),

  showDownloadInFolder: (downloadId: string): Promise<DownloadActionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.DOWNLOAD_SHOW_IN_FOLDER, downloadId),

  clearCompletedDownloads: (): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.DOWNLOAD_CLEAR_COMPLETED),

  respondPermission: (payload: RespondPermissionPayload): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.PERMISSION_RESPOND, payload),

  setPermissionRule: (payload: SetPermissionRulePayload): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.PERMISSION_SET_RULE, payload),

  removePermissionRule: (ruleId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.PERMISSION_REMOVE_RULE, ruleId),

  onStateUpdated: (listener: (snapshot: BrowserSnapshot) => void): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, snapshot: BrowserSnapshot): void => {
      listener(snapshot)
    }
    ipcRenderer.on(IPC_EVENTS.STATE_UPDATED, wrapped)
    return (): void => {
      ipcRenderer.removeListener(IPC_EVENTS.STATE_UPDATED, wrapped)
    }
  },

  onCommand: (listener: (command: BrowserCommandEvent) => void): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, command: BrowserCommandEvent): void => {
      listener(command)
    }
    ipcRenderer.on(IPC_EVENTS.COMMAND, wrapped)
    return (): void => {
      ipcRenderer.removeListener(IPC_EVENTS.COMMAND, wrapped)
    }
  },

  onTabSwitcherUpdated: (listener: (state: TabSwitcherState) => void): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, state: TabSwitcherState): void => {
      listener(state)
    }
    ipcRenderer.on(IPC_EVENTS.TAB_SWITCHER_UPDATED, wrapped)
    return (): void => {
      ipcRenderer.removeListener(IPC_EVENTS.TAB_SWITCHER_UPDATED, wrapped)
    }
  }
}

contextBridge.exposeInMainWorld('nexoAPI', Object.freeze(api))
