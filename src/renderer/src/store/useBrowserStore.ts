import { create } from 'zustand'
import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '@shared/constants'
import type {
  AddBookmarkPayload,
  AddFavoritePayload,
  AddToolPayload,
  BookmarkActionResult,
  BrowserHubTab,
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
  ImportChromeExtensionPayload,
  MoveTabPayload,
  NavigationResult,
  OpenFavoritePayload,
  ProfileActionResult,
  QuickLinkItem,
  ReorderFavoritePayload,
  ReorderToolCategoryPayload,
  ReorderToolPayload,
  RespondPermissionPayload,
  SetPermissionRulePayload,
  SidePanelNavigatePayload,
  SuspendInactivePayload,
  SuspendInactiveResult,
  TabGroupActionResult,
  TabState,
  TabSwitcherState,
  ThemeMode,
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

interface CreateTabOptions {
  groupId?: string | null
  isPinned?: boolean
}

export interface SaveToolDraft {
  toolId?: string
  name: string
  url: string
  description: string
  categoryId: string
  favicon: string | null
}

interface BrowserStoreState {
  snapshot: BrowserSnapshot | null
  isReady: boolean
  addressError: string | null
  addressBarFocusTick: number
  isProfileModalOpen: boolean
  profileActionError: string | null
  isWorkspaceModalOpen: boolean
  workspaceActionError: string | null
  groupActionError: string | null
  isExtensionsModalOpen: boolean
  chromeDiscovery: ChromeDiscoveryResult | null
  isDiscoveringChrome: boolean
  extensionActionError: string | null
  isHubModalOpen: boolean
  isCommandPaletteOpen: boolean
  isCreateCollectionOpen: boolean
  isSaveToolModalOpen: boolean
  saveToolDraft: SaveToolDraft | null
  hubActiveTab: BrowserHubTab
  historyEntries: HistoryEntry[]
  isLoadingHistory: boolean
  hubActionError: string | null
  tabSwitcher: TabSwitcherState
  initialize: () => () => void
  createTab: (url?: string, options?: CreateTabOptions) => Promise<void>
  closeTab: (tabId: string) => Promise<void>
  activateTab: (tabId: string) => Promise<void>
  navigateTab: (input: string, tabId?: string) => Promise<NavigationResult>
  goBack: () => Promise<void>
  goForward: () => Promise<void>
  reloadOrStop: () => Promise<void>
  togglePinTab: (tabId: string) => Promise<void>
  moveTab: (payload: MoveTabPayload) => Promise<void>
  reopenClosedTab: () => Promise<TabState | null>
  suspendTab: (tabId: string) => Promise<boolean>
  suspendInactiveTabs: (payload?: SuspendInactivePayload) => Promise<SuspendInactiveResult>
  toggleActiveTabDevTools: (focusConsole?: boolean) => Promise<void>
  setAutoSuspendMinutes: (minutes: number) => Promise<void>
  getCacheSize: () => Promise<number>
  clearBrowsingData: (payload: ClearBrowsingDataPayload) => Promise<ClearBrowsingDataResult>
  toggleSidePanel: (open?: boolean) => Promise<void>
  navigateSidePanel: (payload: SidePanelNavigatePayload) => Promise<NavigationResult>
  setSidePanelWidth: (width: number) => Promise<void>
  setSidePanelBounds: (bounds: ViewportBounds) => Promise<void>
  sidePanelGoBack: () => Promise<void>
  sidePanelReload: () => Promise<void>
  sidePanelOpenInTab: () => Promise<void>
  openCommandPalette: () => Promise<void>
  closeCommandPalette: () => Promise<void>
  setCreateCollectionOpen: (open: boolean) => void
  openSaveToolModal: (draft?: Partial<SaveToolDraft>) => Promise<void>
  closeSaveToolModal: () => Promise<void>
  createToolCategory: (payload: CreateToolCategoryPayload) => Promise<ToolCategoryActionResult>
  updateToolCategory: (payload: UpdateToolCategoryPayload) => Promise<ToolCategoryActionResult>
  deleteToolCategory: (categoryId: string) => Promise<ToolCategoryActionResult>
  addTool: (payload: AddToolPayload) => Promise<ToolActionResult>
  updateTool: (payload: UpdateToolPayload) => Promise<ToolActionResult>
  removeTool: (toolId: string) => Promise<ToolActionResult>
  reorderTool: (payload: ReorderToolPayload) => Promise<ToolActionResult>
  reorderToolCategory: (payload: ReorderToolCategoryPayload) => Promise<ToolCategoryActionResult>
  exportToolsLibrary: () => Promise<ToolsExportResult>
  importToolsLibrary: () => Promise<ToolsImportResult>
  selectTabSwitcherItem: (tabId: string) => Promise<void>
  commitTabSwitcher: () => Promise<void>
  cancelTabSwitcher: () => Promise<void>
  closeTabFromSwitcher: (tabId: string) => Promise<void>
  createGroup: (payload: CreateTabGroupPayload) => Promise<TabGroupActionResult>
  updateGroup: (payload: UpdateTabGroupPayload) => Promise<TabGroupActionResult>
  toggleGroupCollapse: (groupId: string) => Promise<void>
  deleteGroup: (payload: DeleteTabGroupPayload) => Promise<TabGroupActionResult>
  clearGroupActionError: () => void
  createWorkspace: (payload: CreateWorkspacePayload) => Promise<WorkspaceActionResult>
  updateWorkspace: (payload: UpdateWorkspacePayload) => Promise<WorkspaceActionResult>
  deleteWorkspace: (workspaceId: string) => Promise<WorkspaceActionResult>
  switchWorkspace: (workspaceId: string) => Promise<WorkspaceActionResult>
  openWorkspaceModal: () => Promise<void>
  closeWorkspaceModal: () => Promise<void>
  clearWorkspaceActionError: () => void
  openExtensionsModal: () => Promise<void>
  closeExtensionsModal: () => Promise<void>
  discoverChromeExtensions: () => Promise<ChromeDiscoveryResult | null>
  importChromeExtension: (
    payload: ImportChromeExtensionPayload
  ) => Promise<ExtensionActionResult>
  installExtensionFromFolder: () => Promise<ExtensionActionResult>
  setExtensionEnabled: (
    extensionId: string,
    enabled: boolean
  ) => Promise<ExtensionActionResult>
  setExtensionPinned: (
    extensionId: string,
    isPinned: boolean
  ) => Promise<ExtensionActionResult>
  removeExtension: (extensionId: string) => Promise<ExtensionActionResult>
  openExtensionPopup: (
    extensionId: string,
    anchorRect: ViewportBounds
  ) => Promise<ExtensionActionResult>
  clearExtensionActionError: () => void
  openHubModal: (tab?: BrowserHubTab) => Promise<void>
  closeHubModal: () => Promise<void>
  setHubActiveTab: (tab: BrowserHubTab) => void
  loadHistory: (query?: string) => Promise<void>
  deleteHistoryEntry: (entryId: string) => Promise<void>
  clearHistory: () => Promise<void>
  toggleActiveTabBookmark: () => Promise<BookmarkActionResult | null>
  addBookmark: (payload: AddBookmarkPayload) => Promise<BookmarkActionResult>
  updateBookmark: (payload: UpdateBookmarkPayload) => Promise<BookmarkActionResult>
  removeBookmark: (bookmarkId: string) => Promise<BookmarkActionResult>
  pauseDownload: (downloadId: string) => Promise<DownloadActionResult>
  resumeDownload: (downloadId: string) => Promise<DownloadActionResult>
  cancelDownload: (downloadId: string) => Promise<DownloadActionResult>
  openDownloadFile: (downloadId: string) => Promise<DownloadActionResult>
  showDownloadInFolder: (downloadId: string) => Promise<DownloadActionResult>
  clearCompletedDownloads: () => Promise<void>
  respondPermission: (payload: RespondPermissionPayload) => Promise<void>
  setPermissionRule: (payload: SetPermissionRulePayload) => Promise<void>
  removePermissionRule: (ruleId: string) => Promise<void>
  clearHubActionError: () => void
  exportFullBackup: () => Promise<FullBackupExportResult>
  importFullBackup: () => Promise<FullBackupImportResult>
  toggleTheme: () => Promise<void>
  toggleSidebar: () => Promise<void>
  setSidebarWidth: (width: number, syncMain?: boolean) => Promise<void>
  setQuickLinks: (quickLinks: QuickLinkItem[]) => Promise<void>
  addFavorite: (payload: AddFavoritePayload) => Promise<FavoriteActionResult>
  updateFavorite: (payload: UpdateFavoritePayload) => Promise<FavoriteActionResult>
  removeFavorite: (favoriteId: string) => Promise<FavoriteActionResult>
  reorderFavorite: (payload: ReorderFavoritePayload) => Promise<FavoriteActionResult>
  openFavorite: (payload: OpenFavoritePayload) => Promise<void>
  clearAddressError: () => void
  openProfileModal: () => Promise<void>
  closeProfileModal: () => Promise<void>
  switchProfile: (profileId: string) => Promise<ProfileActionResult>
  createProfile: (payload: CreateProfilePayload) => Promise<ProfileActionResult>
  updateProfile: (payload: UpdateProfilePayload) => Promise<ProfileActionResult>
  deleteProfile: (profileId: string) => Promise<ProfileActionResult>
  clearProfileActionError: () => void
}

function applyThemeClass(theme: ThemeMode): void {
  const root = document.documentElement
  if (theme === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

function clampSidebarWidth(width: number): number {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.round(width)))
}

export const useBrowserStore = create<BrowserStoreState>((set, get) => ({
  snapshot: null,
  isReady: false,
  addressError: null,
  addressBarFocusTick: 0,
  isProfileModalOpen: false,
  profileActionError: null,
  isWorkspaceModalOpen: false,
  workspaceActionError: null,
  groupActionError: null,
  isExtensionsModalOpen: false,
  chromeDiscovery: null,
  isDiscoveringChrome: false,
  extensionActionError: null,
  isHubModalOpen: false,
  isCommandPaletteOpen: false,
  isCreateCollectionOpen: false,
  isSaveToolModalOpen: false,
  saveToolDraft: null,
  hubActiveTab: 'history',
  historyEntries: [],
  isLoadingHistory: false,
  hubActionError: null,
  tabSwitcher: {
    isOpen: false,
    items: [],
    selectedIndex: 0,
    columns: 1,
    backdropDataUrl: null
  },

  initialize: () => {
    const api = window.nexoAPI
    if (!api) {
      set({ isReady: true })
      return () => {}
    }

    let disposed = false

    const unsubscribeState = api.onStateUpdated((nextSnapshot) => {
      if (disposed) return
      applyThemeClass(nextSnapshot.theme)
      set((state) => {
        const previousActiveId = state.snapshot?.activeTabId ?? null
        const previousProfileId = state.snapshot?.activeProfile.id ?? null
        const previousWorkspaceId = state.snapshot?.activeWorkspace.id ?? null
        const contextChanged =
          previousActiveId !== nextSnapshot.activeTabId ||
          previousProfileId !== nextSnapshot.activeProfile.id ||
          previousWorkspaceId !== nextSnapshot.activeWorkspace.id
        return {
          snapshot: nextSnapshot,
          isReady: true,
          addressError: contextChanged ? null : state.addressError
        }
      })
    })

    const unsubscribeCommand = api.onCommand((command) => {
      if (disposed) return
      if (command.type === 'focus-address-bar') {
        set((state) => ({ addressBarFocusTick: state.addressBarFocusTick + 1 }))
      } else if (command.type === 'toggle-sidebar') {
        void get().toggleSidebar()
      } else if (command.type === 'open-hub') {
        void get().openHubModal(command.hubTab ?? 'history')
      } else if (command.type === 'toggle-bookmark') {
        void get().toggleActiveTabBookmark()
      } else if (command.type === 'open-command-palette') {
        if (get().isCommandPaletteOpen) {
          void get().closeCommandPalette()
        } else {
          void get().openCommandPalette()
        }
      } else if (command.type === 'toggle-side-panel') {
        void get().toggleSidePanel()
      } else if (command.type === 'open-save-tool') {
        void get().openSaveToolModal()
      }
    })

    const unsubscribeTabSwitcher = api.onTabSwitcherUpdated((nextSwitcher) => {
      if (disposed) return
      set({ tabSwitcher: nextSwitcher })
    })

    void api
      .getState()
      .then((initialSnapshot) => {
        if (disposed) return
        applyThemeClass(initialSnapshot.theme)
        set({ snapshot: initialSnapshot, isReady: true })
      })
      .catch(() => {
        if (!disposed) {
          set({ isReady: true })
        }
      })

    return () => {
      disposed = true
      unsubscribeState()
      unsubscribeCommand()
      unsubscribeTabSwitcher()
    }
  },

  createTab: async (url, options) => {
    const api = window.nexoAPI
    if (!api) return
    set({ addressError: null })
    const payload: CreateTabPayload = { activate: true }
    if (url) {
      payload.url = url
    }
    if (options?.groupId !== undefined) {
      payload.groupId = options.groupId
    }
    if (options?.isPinned !== undefined) {
      payload.isPinned = options.isPinned
    }
    await api.createTab(payload)
  },

  closeTab: async (tabId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.closeTab(tabId)
  },

  selectTabSwitcherItem: async (tabId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.selectTabSwitcherItem(tabId)
  },

  suspendTab: async (tabId) => {
    const api = window.nexoAPI
    if (!api) return false
    return api.suspendTab(tabId)
  },

  suspendInactiveTabs: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { suspendedCount: 0 }
    return api.suspendInactiveTabs(payload)
  },

  toggleActiveTabDevTools: async (focusConsole) => {
    const api = window.nexoAPI
    if (!api) return
    await api.toggleActiveTabDevTools(focusConsole)
  },

  setAutoSuspendMinutes: async (minutes) => {
    const api = window.nexoAPI
    if (!api) return
    await api.setAutoSuspendMinutes(minutes)
  },

  getCacheSize: async () => {
    const api = window.nexoAPI
    if (!api) return 0
    return api.getCacheSize()
  },

  clearBrowsingData: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      return {
        ok: false,
        clearedCacheBytes: 0,
        error: 'Puente del navegador no disponible.'
      }
    }
    const result = await api.clearBrowsingData(payload)
    if (result.ok && payload.history) {
      set({ historyEntries: [] })
    }
    return result
  },

  toggleSidePanel: async (open) => {
    const api = window.nexoAPI
    if (!api) return
    await api.toggleSidePanel(open)
  },

  navigateSidePanel: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Puente del navegador no disponible.' }
    return api.navigateSidePanel(payload)
  },

  setSidePanelWidth: async (width) => {
    const api = window.nexoAPI
    if (!api) return
    await api.setSidePanelWidth(width)
  },

  setSidePanelBounds: async (bounds) => {
    const api = window.nexoAPI
    if (!api) return
    await api.setSidePanelBounds(bounds)
  },

  sidePanelGoBack: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.sidePanelGoBack()
  },

  sidePanelReload: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.sidePanelReload()
  },

  sidePanelOpenInTab: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.sidePanelOpenInTab()
  },

  openCommandPalette: async () => {
    const api = window.nexoAPI
    if (api) {
      await api.closeExtensionPopup()
    }
    set({
      isProfileModalOpen: false,
      isWorkspaceModalOpen: false,
      isExtensionsModalOpen: false,
      isHubModalOpen: false,
      isCommandPaletteOpen: true
    })
    if (api) {
      await api.setOverlayVisible(true)
    }
    void get().loadHistory()
  },

  closeCommandPalette: async () => {
    const api = window.nexoAPI
    set({ isCommandPaletteOpen: false })
    if (
      api &&
      !get().isProfileModalOpen &&
      !get().isWorkspaceModalOpen &&
      !get().isExtensionsModalOpen &&
      !get().isHubModalOpen &&
      !get().isSaveToolModalOpen
    ) {
      await api.setOverlayVisible(false)
    }
  },

  setCreateCollectionOpen: (open) => {
    set({ isCreateCollectionOpen: open })
  },

  openSaveToolModal: async (draft) => {
    const api = window.nexoAPI
    if (api) {
      await api.closeExtensionPopup()
    }
    const currentSnapshot = get().snapshot
    const activeTab =
      currentSnapshot?.tabs.find((tab) => tab.id === currentSnapshot.activeTabId) ?? null
    const categories = currentSnapshot?.tools.categories ?? []
    const defaultCategoryId = categories[0]?.id ?? ''

    const targetUrl =
      draft?.url ?? (activeTab && !activeTab.isInternal ? activeTab.url : '')
    const existingTool = targetUrl
      ? currentSnapshot?.tools.items.find((item) => item.url === targetUrl)
      : undefined

    const resolvedDraft: SaveToolDraft = {
      toolId: draft?.toolId ?? existingTool?.id,
      name:
        draft?.name ??
        existingTool?.name ??
        (activeTab && !activeTab.isInternal ? activeTab.title : ''),
      url: targetUrl,
      description: draft?.description ?? existingTool?.description ?? '',
      categoryId: draft?.categoryId ?? existingTool?.categoryId ?? defaultCategoryId,
      favicon:
        draft?.favicon !== undefined
          ? draft.favicon
          : (existingTool?.favicon ??
            (activeTab && !activeTab.isInternal ? activeTab.favicon : null))
    }

    set({
      isCommandPaletteOpen: false,
      isProfileModalOpen: false,
      isWorkspaceModalOpen: false,
      isExtensionsModalOpen: false,
      isSaveToolModalOpen: true,
      saveToolDraft: resolvedDraft
    })

    if (api) {
      await api.setOverlayVisible(true)
    }
  },

  closeSaveToolModal: async () => {
    const api = window.nexoAPI
    set({ isSaveToolModalOpen: false, saveToolDraft: null })
    if (
      api &&
      !get().isProfileModalOpen &&
      !get().isWorkspaceModalOpen &&
      !get().isExtensionsModalOpen &&
      !get().isHubModalOpen &&
      !get().isCommandPaletteOpen
    ) {
      await api.setOverlayVisible(false)
    }
  },

  createToolCategory: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.createToolCategory(payload)
  },

  updateToolCategory: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.updateToolCategory(payload)
  },

  deleteToolCategory: async (categoryId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.deleteToolCategory(categoryId)
  },

  reorderToolCategory: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.reorderToolCategory(payload)
  },

  addTool: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.addTool(payload)
  },

  updateTool: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.updateTool(payload)
  },

  removeTool: async (toolId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.removeTool(toolId)
  },

  reorderTool: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.reorderTool(payload)
  },

  exportToolsLibrary: async () => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.exportToolsLibrary()
  },

  importToolsLibrary: async () => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de herramientas no disponible.' }
    return api.importToolsLibrary()
  },

  commitTabSwitcher: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.commitTabSwitcher()
  },

  cancelTabSwitcher: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.cancelTabSwitcher()
  },

  closeTabFromSwitcher: async (tabId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.closeTabFromSwitcher(tabId)
  },

  activateTab: async (tabId) => {
    const api = window.nexoAPI
    if (!api) return
    set({ addressError: null })
    await api.activateTab(tabId)
  },

  navigateTab: async (input, tabId) => {
    const api = window.nexoAPI
    const targetTabId = tabId ?? get().snapshot?.activeTabId ?? null

    if (!api || !targetTabId) {
      const error = 'No hay ninguna pestaña activa disponible para navegar.'
      set({ addressError: error })
      return { ok: false, error }
    }

    const result = await api.navigateTab({ tabId: targetTabId, input })
    if (!result.ok) {
      set({
        addressError: result.error ?? 'No se pudo abrir la dirección introducida.'
      })
    } else {
      set({ addressError: null })
    }
    return result
  },

  goBack: async () => {
    const api = window.nexoAPI
    const activeTabId = get().snapshot?.activeTabId
    if (!api || !activeTabId) return
    set({ addressError: null })
    await api.goBack(activeTabId)
  },

  goForward: async () => {
    const api = window.nexoAPI
    const activeTabId = get().snapshot?.activeTabId
    if (!api || !activeTabId) return
    set({ addressError: null })
    await api.goForward(activeTabId)
  },

  reloadOrStop: async () => {
    const api = window.nexoAPI
    const snapshot = get().snapshot
    if (!api || !snapshot?.activeTabId) return
    const activeTab = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
    if (!activeTab) return

    set({ addressError: null })
    if (activeTab.isLoading) {
      await api.stopTab(activeTab.id)
    } else {
      await api.reloadTab(activeTab.id)
    }
  },

  togglePinTab: async (tabId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.togglePinTab(tabId)
  },

  moveTab: async (payload) => {
    const api = window.nexoAPI
    if (!api) return
    await api.moveTab(payload)
  },

  reopenClosedTab: async () => {
    const api = window.nexoAPI
    if (!api) return null
    return api.reopenClosedTab()
  },

  createGroup: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de grupos.'
      set({ groupActionError: error })
      return { ok: false, error }
    }

    const result = await api.createGroup(payload)
    if (!result.ok) {
      set({ groupActionError: result.error ?? 'No se pudo crear el grupo.' })
    } else {
      set({ groupActionError: null })
    }
    return result
  },

  updateGroup: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de grupos.'
      set({ groupActionError: error })
      return { ok: false, error }
    }

    const result = await api.updateGroup(payload)
    if (!result.ok) {
      set({ groupActionError: result.error ?? 'No se pudo actualizar el grupo.' })
    } else {
      set({ groupActionError: null })
    }
    return result
  },

  toggleGroupCollapse: async (groupId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.toggleGroupCollapse(groupId)
  },

  deleteGroup: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de grupos.'
      set({ groupActionError: error })
      return { ok: false, error }
    }

    const result = await api.deleteGroup(payload)
    if (!result.ok) {
      set({ groupActionError: result.error ?? 'No se pudo eliminar el grupo.' })
    } else {
      set({ groupActionError: null })
    }
    return result
  },

  clearGroupActionError: () => {
    set({ groupActionError: null })
  },

  createWorkspace: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de espacios.'
      set({ workspaceActionError: error })
      return { ok: false, error }
    }

    const result = await api.createWorkspace(payload)
    if (!result.ok) {
      set({ workspaceActionError: result.error ?? 'No se pudo crear el espacio.' })
    } else {
      set({ workspaceActionError: null })
    }
    return result
  },

  updateWorkspace: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de espacios.'
      set({ workspaceActionError: error })
      return { ok: false, error }
    }

    const result = await api.updateWorkspace(payload)
    if (!result.ok) {
      set({
        workspaceActionError: result.error ?? 'No se pudo actualizar el espacio.'
      })
    } else {
      set({ workspaceActionError: null })
    }
    return result
  },

  deleteWorkspace: async (workspaceId) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de espacios.'
      set({ workspaceActionError: error })
      return { ok: false, error }
    }

    const result = await api.deleteWorkspace(workspaceId)
    if (!result.ok) {
      set({ workspaceActionError: result.error ?? 'No se pudo eliminar el espacio.' })
    } else {
      set({ workspaceActionError: null })
    }
    return result
  },

  switchWorkspace: async (workspaceId) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de espacios.'
      set({ workspaceActionError: error })
      return { ok: false, error }
    }

    set({ addressError: null, workspaceActionError: null })
    const result = await api.switchWorkspace(workspaceId)
    if (!result.ok) {
      set({
        workspaceActionError:
          result.error ?? 'No se pudo cambiar al espacio seleccionado.'
      })
    }
    return result
  },

  openWorkspaceModal: async () => {
    const api = window.nexoAPI
    if (api) {
      await api.closeExtensionPopup()
    }
    set({
      isProfileModalOpen: false,
      isExtensionsModalOpen: false,
      isHubModalOpen: false,
      isCommandPaletteOpen: false,
      isWorkspaceModalOpen: true,
      workspaceActionError: null
    })
    if (api) {
      await api.setOverlayVisible(true)
    }
  },

  closeWorkspaceModal: async () => {
    set({ isWorkspaceModalOpen: false, workspaceActionError: null })
    const api = window.nexoAPI
    if (api) {
      const state = get()
      const anyOpen =
        state.isProfileModalOpen ||
        state.isExtensionsModalOpen ||
        state.isHubModalOpen
      await api.setOverlayVisible(anyOpen)
    }
  },

  clearWorkspaceActionError: () => {
    set({ workspaceActionError: null })
  },

  openExtensionsModal: async () => {
    const api = window.nexoAPI
    if (api) {
      await api.closeExtensionPopup()
    }
    set({
      isProfileModalOpen: false,
      isWorkspaceModalOpen: false,
      isHubModalOpen: false,
      isCommandPaletteOpen: false,
      isExtensionsModalOpen: true,
      extensionActionError: null
    })
    if (api) {
      await api.setOverlayVisible(true)
    }
    void get().discoverChromeExtensions()
  },

  closeExtensionsModal: async () => {
    set({ isExtensionsModalOpen: false, extensionActionError: null })
    const api = window.nexoAPI
    if (api) {
      const state = get()
      const anyOpen =
        state.isProfileModalOpen ||
        state.isWorkspaceModalOpen ||
        state.isHubModalOpen
      await api.setOverlayVisible(anyOpen)
    }
  },

  discoverChromeExtensions: async () => {
    const api = window.nexoAPI
    if (!api) return null

    set({ isDiscoveringChrome: true })
    try {
      const result = await api.discoverChromeExtensions()
      set({ chromeDiscovery: result, isDiscoveringChrome: false })
      return result
    } catch {
      const fallback: ChromeDiscoveryResult = {
        found: false,
        chromeUserDataDir: '',
        profiles: [],
        error: 'No se pudo escanear la instalación de Google Chrome en este equipo.'
      }
      set({ chromeDiscovery: fallback, isDiscoveringChrome: false })
      return fallback
    }
  },

  importChromeExtension: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de extensiones.'
      set({ extensionActionError: error })
      return { ok: false, error }
    }

    const result = await api.importChromeExtension(payload)
    if (!result.ok) {
      set({
        extensionActionError:
          result.error ?? 'No se pudo importar la extensión desde Google Chrome.'
      })
    } else {
      set({ extensionActionError: null })
      await get().discoverChromeExtensions()
    }
    return result
  },

  installExtensionFromFolder: async () => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de extensiones.'
      set({ extensionActionError: error })
      return { ok: false, error }
    }

    const result = await api.installExtensionFromFolder()
    if (!result.ok) {
      if (result.error) {
        set({ extensionActionError: result.error })
      }
    } else {
      set({ extensionActionError: null })
      if (get().chromeDiscovery) {
        void get().discoverChromeExtensions()
      }
    }
    return result
  },

  setExtensionEnabled: async (extensionId, enabled) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de extensiones.'
      set({ extensionActionError: error })
      return { ok: false, error }
    }

    const result = await api.setExtensionEnabled({ extensionId, value: enabled })
    if (!result.ok) {
      set({
        extensionActionError:
          result.error ?? 'No se pudo cambiar el estado de la extensión.'
      })
    } else {
      set({ extensionActionError: null })
    }
    return result
  },

  setExtensionPinned: async (extensionId, isPinned) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de extensiones.'
      set({ extensionActionError: error })
      return { ok: false, error }
    }

    const result = await api.setExtensionPinned({ extensionId, value: isPinned })
    if (!result.ok) {
      set({
        extensionActionError:
          result.error ?? 'No se pudo fijar o desfijar la extensión en la barra.'
      })
    } else {
      set({ extensionActionError: null })
    }
    return result
  },

  removeExtension: async (extensionId) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de extensiones.'
      set({ extensionActionError: error })
      return { ok: false, error }
    }

    const result = await api.removeExtension(extensionId)
    if (!result.ok) {
      set({
        extensionActionError: result.error ?? 'No se pudo eliminar la extensión.'
      })
    } else {
      set({ extensionActionError: null })
      if (get().isExtensionsModalOpen) {
        await get().discoverChromeExtensions()
      }
    }
    return result
  },

  openExtensionPopup: async (extensionId, anchorRect) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de extensiones.'
      set({ extensionActionError: error })
      return { ok: false, error }
    }

    const result = await api.openExtensionPopup({ extensionId, anchorRect })
    if (!result.ok && result.error) {
      set({ extensionActionError: result.error })
    }
    return result
  },

  clearExtensionActionError: () => {
    set({ extensionActionError: null })
  },

  openHubModal: async (tab = 'history') => {
    const api = window.nexoAPI
    if (api) {
      await api.closeExtensionPopup()
    }
    set({
      isProfileModalOpen: false,
      isWorkspaceModalOpen: false,
      isExtensionsModalOpen: false,
      isCommandPaletteOpen: false,
      isHubModalOpen: true,
      hubActiveTab: tab,
      hubActionError: null
    })
    if (api) {
      await api.setOverlayVisible(true)
    }
    if (tab === 'history') {
      void get().loadHistory()
    }
  },

  closeHubModal: async () => {
    set({ isHubModalOpen: false, hubActionError: null })
    const api = window.nexoAPI
    if (api) {
      const state = get()
      const anyOpen =
        state.isProfileModalOpen ||
        state.isWorkspaceModalOpen ||
        state.isExtensionsModalOpen
      await api.setOverlayVisible(anyOpen)
    }
  },

  setHubActiveTab: (tab) => {
    set({ hubActiveTab: tab, hubActionError: null })
    if (tab === 'history') {
      void get().loadHistory()
    }
  },

  loadHistory: async (query) => {
    const api = window.nexoAPI
    if (!api) return

    set({ isLoadingHistory: true })
    try {
      const trimmed = query?.trim()
      const entries = await api.listHistory(
        trimmed ? { query: trimmed, limit: 300 } : { limit: 300 }
      )
      set({ historyEntries: entries, isLoadingHistory: false })
    } catch {
      set({
        isLoadingHistory: false,
        hubActionError: 'No se pudo cargar el historial de navegación.'
      })
    }
  },

  deleteHistoryEntry: async (entryId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.deleteHistoryEntry(entryId)
    set((state) => ({
      historyEntries: state.historyEntries.filter((entry) => entry.id !== entryId)
    }))
  },

  clearHistory: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.clearHistory()
    set({ historyEntries: [] })
  },

  toggleActiveTabBookmark: async () => {
    const api = window.nexoAPI
    const snapshot = get().snapshot
    if (!api || !snapshot?.activeTabId) return null

    const activeTab = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
    if (!activeTab || activeTab.isInternal || !activeTab.url) return null

    const result = await api.toggleBookmarkUrl({
      url: activeTab.url,
      title: activeTab.title.trim() || activeTab.url,
      favicon: activeTab.favicon
    })
    if (!result.ok && result.error) {
      set({ hubActionError: result.error })
    }
    return result
  },

  addBookmark: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de favoritos.'
      set({ hubActionError: error })
      return { ok: false, error }
    }

    const result = await api.addBookmark(payload)
    if (!result.ok) {
      set({ hubActionError: result.error ?? 'No se pudo guardar el favorito.' })
    } else {
      set({ hubActionError: null })
    }
    return result
  },

  updateBookmark: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de favoritos.'
      set({ hubActionError: error })
      return { ok: false, error }
    }

    const result = await api.updateBookmark(payload)
    if (!result.ok) {
      set({ hubActionError: result.error ?? 'No se pudo actualizar el favorito.' })
    } else {
      set({ hubActionError: null })
    }
    return result
  },

  removeBookmark: async (bookmarkId) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de favoritos.'
      set({ hubActionError: error })
      return { ok: false, error }
    }

    const result = await api.removeBookmark(bookmarkId)
    if (!result.ok) {
      set({ hubActionError: result.error ?? 'No se pudo eliminar el favorito.' })
    } else {
      set({ hubActionError: null })
    }
    return result
  },

  pauseDownload: async (downloadId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de descargas no disponible.' }
    const result = await api.pauseDownload(downloadId)
    if (!result.ok && result.error) {
      set({ hubActionError: result.error })
    }
    return result
  },

  resumeDownload: async (downloadId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de descargas no disponible.' }
    const result = await api.resumeDownload(downloadId)
    if (!result.ok && result.error) {
      set({ hubActionError: result.error })
    }
    return result
  },

  cancelDownload: async (downloadId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de descargas no disponible.' }
    const result = await api.cancelDownload(downloadId)
    if (!result.ok && result.error) {
      set({ hubActionError: result.error })
    }
    return result
  },

  openDownloadFile: async (downloadId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de descargas no disponible.' }
    const result = await api.openDownloadFile(downloadId)
    if (!result.ok) {
      set({
        hubActionError: result.error ?? 'No se pudo abrir el archivo descargado.'
      })
    } else {
      set({ hubActionError: null })
    }
    return result
  },

  showDownloadInFolder: async (downloadId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de descargas no disponible.' }
    const result = await api.showDownloadInFolder(downloadId)
    if (!result.ok) {
      set({
        hubActionError:
          result.error ?? 'No se pudo mostrar el archivo en su carpeta.'
      })
    } else {
      set({ hubActionError: null })
    }
    return result
  },

  clearCompletedDownloads: async () => {
    const api = window.nexoAPI
    if (!api) return
    await api.clearCompletedDownloads()
  },

  respondPermission: async (payload) => {
    const api = window.nexoAPI
    if (!api) return
    await api.respondPermission(payload)
  },

  setPermissionRule: async (payload) => {
    const api = window.nexoAPI
    if (!api) return
    await api.setPermissionRule(payload)
  },

  removePermissionRule: async (ruleId) => {
    const api = window.nexoAPI
    if (!api) return
    await api.removePermissionRule(ruleId)
  },

  clearHubActionError: () => {
    set({ hubActionError: null })
  },

  toggleTheme: async () => {
    const api = window.nexoAPI
    const currentSnapshot = get().snapshot
    const currentTheme: ThemeMode = currentSnapshot?.theme ?? 'light'
    const nextTheme: ThemeMode = currentTheme === 'dark' ? 'light' : 'dark'

    applyThemeClass(nextTheme)
    if (currentSnapshot) {
      set({ snapshot: { ...currentSnapshot, theme: nextTheme } })
    }

    if (api) {
      await api.setTheme(nextTheme)
    }
  },

  toggleSidebar: async () => {
    const api = window.nexoAPI
    const currentSnapshot = get().snapshot
    if (!currentSnapshot) return

    const nextIsOpen = !currentSnapshot.isSidebarOpen
    const width = clampSidebarWidth(currentSnapshot.sidebarWidth)

    set({ snapshot: { ...currentSnapshot, isSidebarOpen: nextIsOpen, sidebarWidth: width } })

    if (api) {
      await api.setSidebar({ isOpen: nextIsOpen, width })
    }
  },

  setSidebarWidth: async (width, syncMain = true) => {
    const api = window.nexoAPI
    const currentSnapshot = get().snapshot
    if (!currentSnapshot) return

    const clamped = clampSidebarWidth(width)
    set({ snapshot: { ...currentSnapshot, sidebarWidth: clamped } })

    if (syncMain && api) {
      await api.setSidebar({
        isOpen: currentSnapshot.isSidebarOpen,
        width: clamped
      })
    }
  },

  setQuickLinks: async (quickLinks) => {
    const api = window.nexoAPI
    const currentSnapshot = get().snapshot
    if (currentSnapshot) {
      set({ snapshot: { ...currentSnapshot, quickLinks } })
    }
    if (api) {
      await api.setQuickLinks(quickLinks)
    }
  },

  addFavorite: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de favoritos no disponible.' }
    return api.addFavorite(payload)
  },

  updateFavorite: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de favoritos no disponible.' }
    return api.updateFavorite(payload)
  },

  removeFavorite: async (favoriteId) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de favoritos no disponible.' }
    return api.removeFavorite(favoriteId)
  },

  reorderFavorite: async (payload) => {
    const api = window.nexoAPI
    if (!api) return { ok: false, error: 'Servicio de favoritos no disponible.' }
    return api.reorderFavorite(payload)
  },

  openFavorite: async (payload) => {
    const api = window.nexoAPI
    if (!api) return
    await api.openFavorite(payload)
  },

  clearAddressError: () => {
    set({ addressError: null })
  },

  openProfileModal: async () => {
    const api = window.nexoAPI
    if (api) {
      await api.closeExtensionPopup()
    }
    set({
      isWorkspaceModalOpen: false,
      isExtensionsModalOpen: false,
      isHubModalOpen: false,
      isCommandPaletteOpen: false,
      isProfileModalOpen: true,
      profileActionError: null
    })
    if (api) {
      await api.setOverlayVisible(true)
    }
  },

  closeProfileModal: async () => {
    set({ isProfileModalOpen: false, profileActionError: null })
    const api = window.nexoAPI
    if (api) {
      const state = get()
      const anyOpen =
        state.isWorkspaceModalOpen ||
        state.isExtensionsModalOpen ||
        state.isHubModalOpen
      await api.setOverlayVisible(anyOpen)
    }
  },

  switchProfile: async (profileId) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de perfiles.'
      set({ profileActionError: error })
      return { ok: false, error }
    }

    set({ addressError: null, profileActionError: null })
    const result = await api.switchProfile(profileId)
    if (!result.ok) {
      set({
        profileActionError: result.error ?? 'No se pudo cambiar al perfil seleccionado.'
      })
    }
    return result
  },

  createProfile: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de perfiles.'
      set({ profileActionError: error })
      return { ok: false, error }
    }

    const result = await api.createProfile(payload)
    if (!result.ok) {
      set({
        profileActionError: result.error ?? 'No se pudo crear el perfil.'
      })
    } else {
      set({ profileActionError: null })
    }
    return result
  },

  updateProfile: async (payload) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de perfiles.'
      set({ profileActionError: error })
      return { ok: false, error }
    }

    const result = await api.updateProfile(payload)
    if (!result.ok) {
      set({
        profileActionError: result.error ?? 'No se pudo actualizar el perfil.'
      })
    } else {
      set({ profileActionError: null })
    }
    return result
  },

  deleteProfile: async (profileId) => {
    const api = window.nexoAPI
    if (!api) {
      const error = 'No se pudo conectar con el servicio de perfiles.'
      set({ profileActionError: error })
      return { ok: false, error }
    }

    const result = await api.deleteProfile(profileId)
    if (!result.ok) {
      set({
        profileActionError: result.error ?? 'No se pudo eliminar el perfil.'
      })
    } else {
      set({ profileActionError: null })
    }
    return result
  },

  clearProfileActionError: () => {
    set({ profileActionError: null })
  },

  exportFullBackup: async () => {
    const api = window.nexoAPI
    if (!api) {
      return { ok: false, error: 'Servicio de respaldo no disponible.' }
    }
    return api.exportFullBackup()
  },

  importFullBackup: async () => {
    const api = window.nexoAPI
    if (!api) {
      return { ok: false, error: 'Servicio de respaldo no disponible.' }
    }
    return api.importFullBackup()
  }
}))
