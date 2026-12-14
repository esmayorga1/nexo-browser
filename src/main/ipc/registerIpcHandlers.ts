import { dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { IPC_INVOKE } from '@shared/ipc-channels'
import type {
  BookmarkActionResult,
  BrowserSnapshot,
  ChromeDiscoveryResult,
  ClearBrowsingDataResult,
  DownloadActionResult,
  ExtensionActionResult,
  FavoriteActionResult,
  HistoryEntry,
  NavigationResult,
  ProfileActionResult,
  SuspendInactiveResult,
  TabGroupActionResult,
  TabState,
  ToolActionResult,
  ToolCategoryActionResult,
  ToolsExportResult,
  ToolsImportResult,
  FullBackupExportResult,
  FullBackupImportResult,
  WorkspaceActionResult
} from '@shared/types'
import {
  addBookmarkPayloadSchema,
  addFavoritePayloadSchema,
  addToolPayloadSchema,
  autoSuspendMinutesSchema,
  clearBrowsingDataPayloadSchema,
  createProfilePayloadSchema,
  createTabGroupPayloadSchema,
  createTabPayloadSchema,
  createToolCategoryPayloadSchema,
  createWorkspacePayloadSchema,
  deleteTabGroupPayloadSchema,
  devToolsFocusConsoleSchema,
  entityIdSchema,
  extensionIdSchema,
  groupIdSchema,
  historyQueryPayloadSchema,
  importChromeExtensionPayloadSchema,
  moveTabPayloadSchema,
  navigateTabPayloadSchema,
  openExtensionPopupPayloadSchema,
  openFavoritePayloadSchema,
  overlayVisibleSchema,
  profileIdSchema,
  quickLinksListSchema,
  reorderFavoritePayloadSchema,
  reorderToolCategoryPayloadSchema,
  reorderToolPayloadSchema,
  respondPermissionPayloadSchema,
  setPermissionRulePayloadSchema,
  sidePanelNavigatePayloadSchema,
  sidePanelTogglePayloadSchema,
  sidePanelWidthSchema,
  sidebarUpdatePayloadSchema,
  suspendInactivePayloadSchema,
  tabIdSchema,
  themeModeSchema,
  toggleBookmarkPayloadSchema,
  toggleExtensionFlagPayloadSchema,
  updateBookmarkPayloadSchema,
  updateFavoritePayloadSchema,
  updateProfilePayloadSchema,
  updateTabGroupPayloadSchema,
  updateToolCategoryPayloadSchema,
  updateToolPayloadSchema,
  updateWorkspacePayloadSchema,
  viewportBoundsSchema,
  workspaceIdSchema
} from '@shared/validation'
import type { BookmarkService } from '../bookmarks/BookmarkService'
import type { AppConfigService } from '../config/AppConfigService'
import type { DownloadService } from '../downloads/DownloadService'
import type { ChromeExtensionsRuntime } from '../extensions/ChromeExtensionsRuntime'
import type { ExtensionPopupManager } from '../extensions/ExtensionPopupManager'
import type { ExtensionService } from '../extensions/ExtensionService'
import type { HistoryService } from '../history/HistoryService'
import type { PermissionService } from '../permissions/PermissionService'
import type { SessionPersistenceService } from '../persistence/SessionPersistenceService'
import {
  exportDesktopProfileToPortableBackup,
  importPortableBackupToDesktopProfile
} from '../persistence/fullBackupBridge'
import type { ProfileSessionService } from '../profiles/ProfileSessionService'
import type { TabManager } from '../tabs/TabManager'
import type { TabSwitcherController } from '../tabs/TabSwitcherController'
import type { SidePanelManager } from '../panel/SidePanelManager'
import type { ToolsService } from '../tools/ToolsService'
import type { MainWindowManager } from '../window/MainWindowManager'
import type { WorkspaceService } from '../workspaces/WorkspaceService'

export interface RegisterIpcDependencies {
  windowManager: MainWindowManager
  configService: AppConfigService
  profileService: ProfileSessionService
  workspaceService: WorkspaceService
  tabManager: TabManager
  tabSwitcher: TabSwitcherController
  sidePanelManager: SidePanelManager
  sessionPersistence: SessionPersistenceService
  extensionService: ExtensionService
  extensionPopupManager: ExtensionPopupManager
  chromeExtensionsRuntime: ChromeExtensionsRuntime
  historyService: HistoryService
  bookmarkService: BookmarkService
  toolsService: ToolsService
  downloadService: DownloadService
  permissionService: PermissionService
  ensureProfileLoaded: (profileId: string) => Promise<void>
  getSnapshot: () => BrowserSnapshot
  broadcastState: () => void
}

function assertAuthorizedSender(
  event: IpcMainInvokeEvent,
  windowManager: MainWindowManager
): void {
  const mainWindow = windowManager.getWindow()
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.webContents.isDestroyed() ||
    event.sender.id !== mainWindow.webContents.id
  ) {
    throw new Error('Acceso IPC denegado: remitente no autorizado.')
  }
}

/**
 * Registra todos los canales IPC de invocación definidos en IPC_INVOKE.
 * Cada handler verifica la identidad del remitente y valida los argumentos con Zod.
 */
export function registerIpcHandlers(deps: RegisterIpcDependencies): () => void {
  const {
    windowManager,
    configService,
    profileService,
    workspaceService,
    tabManager,
    tabSwitcher,
    sidePanelManager,
    sessionPersistence,
    extensionService,
    extensionPopupManager,
    chromeExtensionsRuntime,
    historyService,
    bookmarkService,
    toolsService,
    downloadService,
    permissionService,
    ensureProfileLoaded,
    getSnapshot,
    broadcastState
  } = deps

  const getTabCount = (profileId: string): number => tabManager.getTabCountForProfile(profileId)
  const getWorkspaceTabCount = (profileId: string) => (workspaceId: string): number =>
    tabManager.getTabCountForWorkspace(profileId, workspaceId)

  const channels = Object.values(IPC_INVOKE)
  for (const channel of channels) {
    ipcMain.removeHandler(channel)
  }

  ipcMain.handle(IPC_INVOKE.BROWSER_GET_STATE, (event): BrowserSnapshot => {
    assertAuthorizedSender(event, windowManager)
    return getSnapshot()
  })

  ipcMain.handle(IPC_INVOKE.TAB_CREATE, (event, rawPayload: unknown): TabState => {
    assertAuthorizedSender(event, windowManager)
    const payload = createTabPayloadSchema.parse(rawPayload)
    return tabManager.createTab(payload)
  })

  ipcMain.handle(IPC_INVOKE.TAB_CLOSE, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.closeTab(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_ACTIVATE, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.activateTab(tabId)
  })

  ipcMain.handle(
    IPC_INVOKE.TAB_NAVIGATE,
    async (event, rawPayload: unknown): Promise<NavigationResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = navigateTabPayloadSchema.parse(rawPayload)
      const targetTabId = payload.tabId ?? tabManager.getActiveTabId()
      if (!targetTabId) {
        return { ok: false, error: 'No hay ninguna pestaña activa para navegar.' }
      }
      return tabManager.navigateTab(targetTabId, payload.input)
    }
  )

  ipcMain.handle(IPC_INVOKE.TAB_GO_BACK, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.goBack(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_GO_FORWARD, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.goForward(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_RELOAD, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.reloadTab(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_STOP, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.stopTab(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_TOGGLE_PIN, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabManager.togglePinTab(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_MOVE, (event, rawPayload: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const payload = moveTabPayloadSchema.parse(rawPayload)
    tabManager.moveTab(payload)
  })

  ipcMain.handle(IPC_INVOKE.TAB_REOPEN_CLOSED, (event): TabState | null => {
    assertAuthorizedSender(event, windowManager)
    return tabManager.reopenLastClosedTab()
  })

  ipcMain.handle(IPC_INVOKE.TAB_SUSPEND, (event, rawTabId: unknown): boolean => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    return tabManager.suspendTab(tabId)
  })

  ipcMain.handle(
    IPC_INVOKE.TAB_SUSPEND_INACTIVE,
    (event, rawPayload?: unknown): SuspendInactiveResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = suspendInactivePayloadSchema.parse(rawPayload)
      const suspendedCount = tabManager.suspendInactiveTabs(payload)
      return { suspendedCount }
    }
  )

  ipcMain.handle(
    IPC_INVOKE.MEMORY_SET_AUTO_SUSPEND,
    async (event, rawMinutes: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const minutes = autoSuspendMinutesSchema.parse(rawMinutes)
      await profileService.setActiveAutoSuspendMinutes(minutes)
      broadcastState()
    }
  )

  ipcMain.handle(IPC_INVOKE.TAB_TOGGLE_DEVTOOLS, (event, rawFocusConsole?: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const focusConsole = devToolsFocusConsoleSchema.parse(rawFocusConsole)
    tabManager.toggleActiveTabDevTools(Boolean(focusConsole))
  })

  ipcMain.handle(IPC_INVOKE.PRIVACY_GET_CACHE_SIZE, async (event): Promise<number> => {
    assertAuthorizedSender(event, windowManager)
    return profileService.getActiveCacheSize()
  })

  ipcMain.handle(
    IPC_INVOKE.PRIVACY_CLEAR_DATA,
    async (event, rawPayload: unknown): Promise<ClearBrowsingDataResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = clearBrowsingDataPayloadSchema.parse(rawPayload)
      try {
        const { clearedCacheBytes } = await profileService.clearActiveBrowsingData(payload)
        if (payload.history) {
          const activeProfileId = profileService.getActiveProfile().id
          await historyService.clearProfile(activeProfileId)
        }
        broadcastState()
        return {
          ok: true,
          clearedCacheBytes
        }
      } catch {
        return {
          ok: false,
          clearedCacheBytes: 0,
          error: 'No se pudieron borrar los datos de navegación seleccionados.'
        }
      }
    }
  )

  ipcMain.handle(IPC_INVOKE.SIDE_PANEL_TOGGLE, (event, rawOpen?: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const open = sidePanelTogglePayloadSchema.parse(rawOpen)
    sidePanelManager.toggle(open)
  })

  ipcMain.handle(
    IPC_INVOKE.SIDE_PANEL_NAVIGATE,
    async (event, rawPayload: unknown): Promise<NavigationResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = sidePanelNavigatePayloadSchema.parse(rawPayload)
      return sidePanelManager.navigate(payload.input)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.SIDE_PANEL_SET_WIDTH,
    async (event, rawWidth: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const width = sidePanelWidthSchema.parse(rawWidth)
      await sidePanelManager.setWidth(width)
    }
  )

  ipcMain.handle(IPC_INVOKE.SIDE_PANEL_SET_BOUNDS, (event, rawBounds: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const bounds = viewportBoundsSchema.parse(rawBounds)
    sidePanelManager.setBounds(bounds)
  })

  ipcMain.handle(IPC_INVOKE.SIDE_PANEL_GO_BACK, (event): void => {
    assertAuthorizedSender(event, windowManager)
    sidePanelManager.goBack()
  })

  ipcMain.handle(IPC_INVOKE.SIDE_PANEL_RELOAD, (event): void => {
    assertAuthorizedSender(event, windowManager)
    sidePanelManager.reload()
  })

  ipcMain.handle(IPC_INVOKE.SIDE_PANEL_OPEN_IN_TAB, (event): void => {
    assertAuthorizedSender(event, windowManager)
    sidePanelManager.openCurrentInTab()
  })

  ipcMain.handle(IPC_INVOKE.TAB_SWITCHER_SELECT, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabSwitcher.selectAndCommit(tabId)
  })

  ipcMain.handle(IPC_INVOKE.TAB_SWITCHER_COMMIT, (event): void => {
    assertAuthorizedSender(event, windowManager)
    tabSwitcher.commit()
  })

  ipcMain.handle(IPC_INVOKE.TAB_SWITCHER_CANCEL, (event): void => {
    assertAuthorizedSender(event, windowManager)
    tabSwitcher.cancel()
  })

  ipcMain.handle(IPC_INVOKE.TAB_SWITCHER_CLOSE_TAB, (event, rawTabId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const tabId = tabIdSchema.parse(rawTabId)
    tabSwitcher.closeTabFromSwitcher(tabId)
  })

  ipcMain.handle(
    IPC_INVOKE.GROUP_CREATE,
    (event, rawPayload: unknown): TabGroupActionResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = createTabGroupPayloadSchema.parse(rawPayload)
      return tabManager.createGroup(payload)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.GROUP_UPDATE,
    (event, rawPayload: unknown): TabGroupActionResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateTabGroupPayloadSchema.parse(rawPayload)
      return tabManager.updateGroup(payload)
    }
  )

  ipcMain.handle(IPC_INVOKE.GROUP_TOGGLE_COLLAPSE, (event, rawGroupId: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const groupId = groupIdSchema.parse(rawGroupId)
    tabManager.toggleGroupCollapse(groupId)
  })

  ipcMain.handle(
    IPC_INVOKE.GROUP_DELETE,
    (event, rawPayload: unknown): TabGroupActionResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = deleteTabGroupPayloadSchema.parse(rawPayload)
      return tabManager.deleteGroup(payload)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.WORKSPACE_CREATE,
    (event, rawPayload: unknown): WorkspaceActionResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = createWorkspacePayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = workspaceService.createWorkspace(
        activeProfileId,
        payload,
        getWorkspaceTabCount(activeProfileId)
      )
      if (result.ok) {
        broadcastState()
        sessionPersistence.scheduleSave(activeProfileId)
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.WORKSPACE_UPDATE,
    (event, rawPayload: unknown): WorkspaceActionResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateWorkspacePayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = workspaceService.updateWorkspace(
        activeProfileId,
        payload,
        getWorkspaceTabCount(activeProfileId)
      )
      if (result.ok) {
        broadcastState()
        sessionPersistence.scheduleSave(activeProfileId)
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.WORKSPACE_SWITCH,
    (event, rawWorkspaceId: unknown): WorkspaceActionResult => {
      assertAuthorizedSender(event, windowManager)
      const workspaceId = workspaceIdSchema.parse(rawWorkspaceId)
      const activeProfileId = profileService.getActiveProfile().id
      const result = workspaceService.switchWorkspace(
        activeProfileId,
        workspaceId,
        getWorkspaceTabCount(activeProfileId)
      )
      if (!result.ok) {
        return result
      }

      tabManager.handleWorkspaceSwitched(workspaceId)
      sessionPersistence.scheduleSave(activeProfileId)

      return {
        ok: true,
        workspace: workspaceService.getActiveWorkspace(
          activeProfileId,
          getWorkspaceTabCount(activeProfileId)
        )
      }
    }
  )

  ipcMain.handle(
    IPC_INVOKE.WORKSPACE_DELETE,
    async (event, rawWorkspaceId: unknown): Promise<WorkspaceActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const workspaceId = workspaceIdSchema.parse(rawWorkspaceId)
      const activeProfileId = profileService.getActiveProfile().id

      const canDelete = workspaceService.canDeleteWorkspace(activeProfileId, workspaceId)
      if (!canDelete.ok) {
        return { ok: false, error: canDelete.error }
      }

      tabManager.destroyWorkspaceTabsAndGroups(activeProfileId, workspaceId)
      await profileService.removeFavoritesForWorkspace(activeProfileId, workspaceId)
      const deleteResult = workspaceService.deleteWorkspace(activeProfileId, workspaceId)
      if (!deleteResult.ok) {
        return { ok: false, error: deleteResult.error }
      }

      if (deleteResult.nextActiveWorkspaceId) {
        tabManager.handleWorkspaceSwitched(deleteResult.nextActiveWorkspaceId)
      } else {
        broadcastState()
      }

      sessionPersistence.scheduleSave(activeProfileId)

      return {
        ok: true,
        workspace: workspaceService.getActiveWorkspace(
          activeProfileId,
          getWorkspaceTabCount(activeProfileId)
        )
      }
    }
  )

  ipcMain.handle(IPC_INVOKE.VIEWPORT_SET_BOUNDS, (event, rawBounds: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const bounds = viewportBoundsSchema.parse(rawBounds)
    tabManager.setViewportBounds(bounds)
  })

  ipcMain.handle(IPC_INVOKE.UI_SET_THEME, async (event, rawTheme: unknown): Promise<void> => {
    assertAuthorizedSender(event, windowManager)
    const theme = themeModeSchema.parse(rawTheme)
    await profileService.setActiveProfileTheme(theme)
    windowManager.updateThemeOverlay(theme)
    broadcastState()
  })

  ipcMain.handle(IPC_INVOKE.UI_SET_SIDEBAR, async (event, rawPayload: unknown): Promise<void> => {
    assertAuthorizedSender(event, windowManager)
    const payload = sidebarUpdatePayloadSchema.parse(rawPayload)
    await configService.setSidebar(payload.isOpen, payload.width)
    tabManager.reapplyActiveBounds(true)
    broadcastState()
  })

  ipcMain.handle(IPC_INVOKE.UI_SET_OVERLAY_VISIBLE, (event, rawVisible: unknown): void => {
    assertAuthorizedSender(event, windowManager)
    const visible = overlayVisibleSchema.parse(rawVisible)
    if (visible) {
      extensionPopupManager.closePopup()
    }
    tabManager.setOverlayVisible(visible)
    sidePanelManager.setOverlayVisible(visible)
  })

  ipcMain.handle(
    IPC_INVOKE.UI_SET_QUICK_LINKS,
    async (event, rawQuickLinks: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const quickLinks = quickLinksListSchema.parse(rawQuickLinks)
      await profileService.setActiveQuickLinks(quickLinks)
      broadcastState()
    }
  )

  ipcMain.handle(
    IPC_INVOKE.FAVORITE_ADD,
    async (event, rawPayload: unknown): Promise<FavoriteActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = addFavoritePayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const activeWorkspaceId = workspaceService.getActiveWorkspaceId(activeProfileId)
      const result = await profileService.addActiveFavorite(payload, activeWorkspaceId)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.FAVORITE_UPDATE,
    async (event, rawPayload: unknown): Promise<FavoriteActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateFavoritePayloadSchema.parse(rawPayload)
      const result = await profileService.updateActiveFavorite(payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.FAVORITE_REMOVE,
    async (event, rawFavoriteId: unknown): Promise<FavoriteActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const favoriteId = entityIdSchema.parse(rawFavoriteId)
      const result = await profileService.removeActiveFavorite(favoriteId)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.FAVORITE_REORDER,
    async (event, rawPayload: unknown): Promise<FavoriteActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = reorderFavoritePayloadSchema.parse(rawPayload)
      const result = await profileService.reorderActiveFavorite(payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.FAVORITE_OPEN,
    async (event, rawPayload: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const payload = openFavoritePayloadSchema.parse(rawPayload)
      const favorite = profileService
        .getActiveFavorites()
        .find((item) => item.id === payload.favoriteId)
      if (!favorite) return
      tabManager.openOrFocusFavorite(favorite, Boolean(payload.forceNewTab))
    }
  )

  ipcMain.handle(
    IPC_INVOKE.PROFILE_CREATE,
    async (event, rawPayload: unknown): Promise<ProfileActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = createProfilePayloadSchema.parse(rawPayload)
      const result = await profileService.createProfile(payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.PROFILE_UPDATE,
    async (event, rawPayload: unknown): Promise<ProfileActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateProfilePayloadSchema.parse(rawPayload)
      const result = await profileService.updateProfile(payload)
      if (result.ok) {
        const activeProfile = profileService.getActiveProfile(getTabCount)
        if (payload.profileId === activeProfile.id) {
          windowManager.updateThemeOverlay(activeProfile.theme)
        }
        broadcastState()
        const updatedProfile = profileService.getProfileById(payload.profileId, getTabCount)
        return {
          ok: true,
          profile: updatedProfile ?? result.profile
        }
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.PROFILE_SWITCH,
    async (event, rawProfileId: unknown): Promise<ProfileActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const profileId = profileIdSchema.parse(rawProfileId)
      const previousProfileId = profileService.getActiveProfile().id

      extensionPopupManager.closePopup()

      if (previousProfileId !== profileId) {
        await sessionPersistence.flushProfile(previousProfileId)
      }

      const result = await profileService.switchProfile(profileId)
      if (!result.ok || !result.profile) {
        return result
      }

      await ensureProfileLoaded(profileId)
      await configService.setActiveProfileId(profileId)
      windowManager.updateThemeOverlay(result.profile.theme)
      tabManager.handleProfileSwitched(profileId)
      sidePanelManager.handleProfileSwitched()
      broadcastState()

      return {
        ok: true,
        profile: profileService.getActiveProfile(getTabCount)
      }
    }
  )

  ipcMain.handle(
    IPC_INVOKE.PROFILE_DELETE,
    async (event, rawProfileId: unknown): Promise<ProfileActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const profileId = profileIdSchema.parse(rawProfileId)

      const canDelete = profileService.canDeleteProfile(profileId)
      if (!canDelete.ok) {
        return { ok: false, error: canDelete.error }
      }

      extensionPopupManager.closePopup()
      extensionService.unloadProfileExtensions(profileId)
      historyService.unloadProfile(profileId)
      bookmarkService.unloadProfile(profileId)
      toolsService.unloadProfile(profileId)
      permissionService.unloadProfile(profileId)
      downloadService.unloadProfile(profileId)
      sessionPersistence.cancelProfile(profileId)
      tabManager.destroyProfileTabs(profileId)
      sidePanelManager.destroyProfilePanel(profileId)
      workspaceService.removeProfile(profileId)

      const deleteResult = await profileService.deleteProfile(profileId)
      if (!deleteResult.ok) {
        return { ok: false, error: deleteResult.error }
      }

      if (deleteResult.nextActiveProfileId) {
        await ensureProfileLoaded(deleteResult.nextActiveProfileId)
        await configService.setActiveProfileId(deleteResult.nextActiveProfileId)
        const nextProfile = profileService.getActiveProfile(getTabCount)
        windowManager.updateThemeOverlay(nextProfile.theme)
        tabManager.handleProfileSwitched(deleteResult.nextActiveProfileId)
        sidePanelManager.handleProfileSwitched()
      }

      broadcastState()

      return {
        ok: true,
        profile: profileService.getActiveProfile(getTabCount)
      }
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_DISCOVER_CHROME,
    async (event): Promise<ChromeDiscoveryResult> => {
      assertAuthorizedSender(event, windowManager)
      const activeProfileId = profileService.getActiveProfile().id
      return extensionService.discoverChromeExtensions(activeProfileId)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_IMPORT_CHROME,
    async (event, rawPayload: unknown): Promise<ExtensionActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = importChromeExtensionPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await extensionService.importFromChrome(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_INSTALL_FOLDER,
    async (event): Promise<ExtensionActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const mainWindow = windowManager.getWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'La ventana principal no está disponible.' }
      }

      const selection = await dialog.showOpenDialog(mainWindow, {
        title: 'Seleccionar carpeta de extensión',
        properties: ['openDirectory']
      })

      if (selection.canceled || selection.filePaths.length === 0) {
        return { ok: false, error: 'Selección cancelada.' }
      }

      const activeProfileId = profileService.getActiveProfile().id
      const result = await extensionService.installFromLocalFolder(
        activeProfileId,
        selection.filePaths[0]
      )
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_SET_ENABLED,
    async (event, rawPayload: unknown): Promise<ExtensionActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = toggleExtensionFlagPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id

      if (!payload.value && extensionPopupManager.getOpenExtensionId() === payload.extensionId) {
        extensionPopupManager.closePopup()
      }

      const result = await extensionService.setExtensionEnabled(
        activeProfileId,
        payload.extensionId,
        payload.value
      )
      broadcastState()
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_SET_PINNED,
    async (event, rawPayload: unknown): Promise<ExtensionActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = toggleExtensionFlagPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await extensionService.setExtensionPinned(
        activeProfileId,
        payload.extensionId,
        payload.value
      )
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_REMOVE,
    async (event, rawExtensionId: unknown): Promise<ExtensionActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const extensionId = extensionIdSchema.parse(rawExtensionId)
      const activeProfileId = profileService.getActiveProfile().id

      if (extensionPopupManager.getOpenExtensionId() === extensionId) {
        extensionPopupManager.closePopup()
      }

      const result = await extensionService.removeExtension(activeProfileId, extensionId)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.EXTENSIONS_OPEN_POPUP,
    (event, rawPayload: unknown): ExtensionActionResult => {
      assertAuthorizedSender(event, windowManager)
      const payload = openExtensionPopupPayloadSchema.parse(rawPayload)
      const mainWindow = windowManager.getWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'La ventana principal no está disponible.' }
      }

      const activeProfile = profileService.getActiveProfile()
      const target = extensionService.getExtensionForPopup(activeProfile.id, payload.extensionId)
      if (!target) {
        return { ok: false, error: 'No se encontró la extensión seleccionada.' }
      }

      if (!target.extension.enabled || !target.extension.runtimeId) {
        return {
          ok: false,
          error: 'La extensión debe estar activada para abrir su ventana emergente.'
        }
      }

      const activeView = tabManager.getActiveTabView()
      if (activeView && !activeView.webContents.isDestroyed()) {
        chromeExtensionsRuntime.selectTab(activeProfile.id, activeView.webContents)
      }

      if (target.extension.popupPath) {
        const outcome = extensionPopupManager.openPopup({
          parentWindow: mainWindow,
          partition: target.partition,
          extensionId: target.extension.id,
          runtimeId: target.extension.runtimeId,
          popupPath: target.extension.popupPath,
          anchorRect: payload.anchorRect,
          theme: activeProfile.theme
        })

        if (!outcome.ok) {
          return { ok: false, error: outcome.error }
        }

        return { ok: true, extension: target.extension }
      }

      // Extensiones sin popup (ej. Notion Web Clipper, selectores de color): disparar chrome.action.onClicked
      const dispatched = chromeExtensionsRuntime.dispatchActionClick(
        activeProfile.id,
        target.extension.runtimeId,
        activeView?.webContents ?? null
      )
      if (dispatched) {
        return { ok: true, extension: target.extension }
      }

      if (target.extension.optionsPath) {
        const outcome = extensionPopupManager.openPopup({
          parentWindow: mainWindow,
          partition: target.partition,
          extensionId: target.extension.id,
          runtimeId: target.extension.runtimeId,
          popupPath: target.extension.optionsPath,
          anchorRect: payload.anchorRect,
          theme: activeProfile.theme
        })
        if (!outcome.ok) {
          return { ok: false, error: outcome.error }
        }
        return { ok: true, extension: target.extension }
      }

      return {
        ok: false,
        error: 'Abre primero una página web para ejecutar esta extensión.'
      }
    }
  )

  ipcMain.handle(IPC_INVOKE.EXTENSIONS_CLOSE_POPUP, (event): void => {
    assertAuthorizedSender(event, windowManager)
    extensionPopupManager.closePopup()
  })

  // === Fase 4: Historial ===
  ipcMain.handle(
    IPC_INVOKE.HISTORY_LIST,
    async (event, rawPayload: unknown): Promise<HistoryEntry[]> => {
      assertAuthorizedSender(event, windowManager)
      const payload = historyQueryPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      return historyService.list(activeProfileId, payload?.query, payload?.limit)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.HISTORY_DELETE_ENTRY,
    async (event, rawEntryId: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const entryId = entityIdSchema.parse(rawEntryId)
      const activeProfileId = profileService.getActiveProfile().id
      await historyService.deleteEntry(activeProfileId, entryId)
    }
  )

  ipcMain.handle(IPC_INVOKE.HISTORY_CLEAR, async (event): Promise<void> => {
    assertAuthorizedSender(event, windowManager)
    const activeProfileId = profileService.getActiveProfile().id
    await historyService.clearProfile(activeProfileId)
  })

  // === Fase 4: Favoritos ===
  ipcMain.handle(
    IPC_INVOKE.BOOKMARK_ADD,
    async (event, rawPayload: unknown): Promise<BookmarkActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = addBookmarkPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await bookmarkService.add(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.BOOKMARK_UPDATE,
    async (event, rawPayload: unknown): Promise<BookmarkActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateBookmarkPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await bookmarkService.update(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.BOOKMARK_REMOVE,
    async (event, rawBookmarkId: unknown): Promise<BookmarkActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const bookmarkId = entityIdSchema.parse(rawBookmarkId)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await bookmarkService.remove(activeProfileId, bookmarkId)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.BOOKMARK_TOGGLE_URL,
    async (event, rawPayload: unknown): Promise<BookmarkActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = toggleBookmarkPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await bookmarkService.toggleUrl(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  // === Biblioteca de Herramientas ===
  ipcMain.handle(
    IPC_INVOKE.TOOL_CATEGORY_CREATE,
    async (event, rawPayload: unknown): Promise<ToolCategoryActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = createToolCategoryPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.createCategory(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_CATEGORY_UPDATE,
    async (event, rawPayload: unknown): Promise<ToolCategoryActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateToolCategoryPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.updateCategory(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_CATEGORY_DELETE,
    async (event, rawCategoryId: unknown): Promise<ToolCategoryActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const categoryId = entityIdSchema.parse(rawCategoryId)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.deleteCategory(activeProfileId, categoryId)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_CATEGORY_REORDER,
    async (event, rawPayload: unknown): Promise<ToolCategoryActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = reorderToolCategoryPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.reorderCategory(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_ADD,
    async (event, rawPayload: unknown): Promise<ToolActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = addToolPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.addTool(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_UPDATE,
    async (event, rawPayload: unknown): Promise<ToolActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = updateToolPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.updateTool(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_REMOVE,
    async (event, rawToolId: unknown): Promise<ToolActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const toolId = entityIdSchema.parse(rawToolId)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.removeTool(activeProfileId, toolId)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(
    IPC_INVOKE.TOOL_REORDER,
    async (event, rawPayload: unknown): Promise<ToolActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const payload = reorderToolPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      const result = await toolsService.reorderTool(activeProfileId, payload)
      if (result.ok) {
        broadcastState()
      }
      return result
    }
  )

  ipcMain.handle(IPC_INVOKE.TOOL_EXPORT, async (event): Promise<ToolsExportResult> => {
    assertAuthorizedSender(event, windowManager)
    const mainWindow = windowManager.getWindow()
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'La ventana principal no está disponible.' }
    }

    const activeProfile = profileService.getActiveProfile()
    const safeSlug =
      activeProfile.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'perfil'

    const saveResult = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar biblioteca de Herramientas',
      defaultPath: `nexo-herramientas-${safeSlug}.json`,
      filters: [{ name: 'Biblioteca Nexo (JSON)', extensions: ['json'] }]
    })

    if (saveResult.canceled || !saveResult.filePath) {
      return { ok: false, canceled: true }
    }

    try {
      const payload = await toolsService.exportLibrary(activeProfile.id)
      await writeFile(saveResult.filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
      return {
        ok: true,
        filePath: saveResult.filePath,
        exportedToolsCount: payload.items.length,
        exportedCategoriesCount: payload.categories.length
      }
    } catch {
      return {
        ok: false,
        error: 'No se pudo escribir el archivo de exportación en la ruta seleccionada.'
      }
    }
  })

  ipcMain.handle(IPC_INVOKE.TOOL_IMPORT, async (event): Promise<ToolsImportResult> => {
    assertAuthorizedSender(event, windowManager)
    const mainWindow = windowManager.getWindow()
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'La ventana principal no está disponible.' }
    }

    const openResult = await dialog.showOpenDialog(mainWindow, {
      title: 'Importar biblioteca de Herramientas',
      properties: ['openFile'],
      filters: [{ name: 'Biblioteca Nexo (JSON)', extensions: ['json'] }]
    })

    if (openResult.canceled || openResult.filePaths.length === 0) {
      return { ok: false, canceled: true }
    }

    const filePath = openResult.filePaths[0]
    try {
      const fileInfo = await stat(filePath)
      if (fileInfo.size > 5 * 1024 * 1024) {
        return {
          ok: false,
          error: 'El archivo seleccionado supera el tamaño máximo permitido (5 MB).'
        }
      }
      const rawText = await readFile(filePath, 'utf8')
      const parsedJson: unknown = JSON.parse(rawText)
      const activeProfileId = profileService.getActiveProfile().id
      const importResult = await toolsService.importLibrary(activeProfileId, parsedJson)
      if (importResult.ok) {
        broadcastState()
      }
      return importResult
    } catch {
      return {
        ok: false,
        error: 'No se pudo leer o interpretar el archivo JSON seleccionado.'
      }
    }
  })

  // === Respaldo completo portable (compatible bidireccionalmente con la extensión Nexo en Chrome/Edge/Brave) ===
  ipcMain.handle(
    IPC_INVOKE.BACKUP_EXPORT_FULL,
    async (event): Promise<FullBackupExportResult> => {
      assertAuthorizedSender(event, windowManager)
      const mainWindow = windowManager.getWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'La ventana principal no está disponible.' }
      }

      const activeProfile = profileService.getActiveProfile()
      const dateStamp = new Date().toISOString().slice(0, 10)
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'Exportar respaldo completo de Nexo (compatible con Chrome/Edge/Brave)',
        defaultPath: `nexo-respaldo-completo-${dateStamp}.json`,
        filters: [{ name: 'Respaldo completo Nexo (JSON)', extensions: ['json'] }]
      })

      if (saveResult.canceled || !saveResult.filePath) {
        return { ok: false, canceled: true }
      }

      try {
        const sessionSnapshot = tabManager.exportProfileSession(activeProfile.id)
        const toolsLibrary = toolsService.getLibrary(activeProfile.id)
        const favorites = profileService.getFavoritesForProfile(activeProfile.id)
        const backupPayload = exportDesktopProfileToPortableBackup(
          sessionSnapshot,
          toolsLibrary,
          {
            theme: activeProfile.theme,
            autoSuspendMinutes: profileService.getActiveAutoSuspendMinutes()
          },
          Date.now(),
          favorites
        )

        await writeFile(saveResult.filePath, `${JSON.stringify(backupPayload, null, 2)}\n`, 'utf8')
        return {
          ok: true,
          filePath: saveResult.filePath,
          workspacesCount: backupPayload.workspaces.length,
          hiddenCollectionsCount: backupPayload.hiddenCollections.length,
          toolsCount: backupPayload.tools.items.length
        }
      } catch {
        return {
          ok: false,
          error: 'No se pudo guardar el archivo de respaldo completo en la ruta seleccionada.'
        }
      }
    }
  )

  ipcMain.handle(
    IPC_INVOKE.BACKUP_IMPORT_FULL,
    async (event): Promise<FullBackupImportResult> => {
      assertAuthorizedSender(event, windowManager)
      const mainWindow = windowManager.getWindow()
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'La ventana principal no está disponible.' }
      }

      const openResult = await dialog.showOpenDialog(mainWindow, {
        title: 'Importar respaldo completo de Nexo (Desktop o Extensión Chrome/Edge/Brave)',
        properties: ['openFile'],
        filters: [{ name: 'Respaldo completo Nexo (JSON)', extensions: ['json'] }]
      })

      if (openResult.canceled || openResult.filePaths.length === 0) {
        return { ok: false, canceled: true }
      }

      const filePath = openResult.filePaths[0]
      try {
        const fileInfo = await stat(filePath)
        if (fileInfo.size > 10 * 1024 * 1024) {
          return {
            ok: false,
            error: 'El archivo seleccionado supera el tamaño máximo permitido (10 MB).'
          }
        }
        const rawText = await readFile(filePath, 'utf8')
        const converted = importPortableBackupToDesktopProfile(rawText)
        if (!converted.ok) {
          return { ok: false, error: converted.error }
        }

        const activeProfileId = profileService.getActiveProfile().id
        tabManager.restoreProfileSession(activeProfileId, converted.data.session)

        if (converted.data.favorites.length > 0) {
          await profileService.setFavoritesForProfile(activeProfileId, converted.data.favorites)
        }

        let importedToolsCount = 0
        if (converted.data.toolsImportPayload) {
          const toolsRes = await toolsService.importLibrary(
            activeProfileId,
            converted.data.toolsImportPayload
          )
          if (toolsRes.ok) {
            importedToolsCount = toolsRes.importedToolsCount ?? 0
          }
        }

        await profileService.setActiveProfileTheme(converted.data.settings.theme)
        await profileService.setActiveAutoSuspendMinutes(
          converted.data.settings.autoSuspendMinutes
        )
        windowManager.updateThemeOverlay(converted.data.settings.theme)
        await sessionPersistence.flushProfile(activeProfileId)
        broadcastState()

        return {
          ok: true,
          workspacesCount: converted.data.summary.workspacesCount,
          groupsCount: converted.data.summary.groupsCount,
          tabsCount: converted.data.summary.tabsCount,
          importedToolsCount
        }
      } catch {
        return {
          ok: false,
          error: 'No se pudo leer o aplicar el archivo de respaldo completo.'
        }
      }
    }
  )

  // === Fase 4: Descargas ===
  ipcMain.handle(
    IPC_INVOKE.DOWNLOAD_PAUSE,
    (event, rawDownloadId: unknown): DownloadActionResult => {
      assertAuthorizedSender(event, windowManager)
      const downloadId = entityIdSchema.parse(rawDownloadId)
      const activeProfileId = profileService.getActiveProfile().id
      return downloadService.pause(activeProfileId, downloadId)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.DOWNLOAD_RESUME,
    (event, rawDownloadId: unknown): DownloadActionResult => {
      assertAuthorizedSender(event, windowManager)
      const downloadId = entityIdSchema.parse(rawDownloadId)
      const activeProfileId = profileService.getActiveProfile().id
      return downloadService.resume(activeProfileId, downloadId)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.DOWNLOAD_CANCEL,
    (event, rawDownloadId: unknown): DownloadActionResult => {
      assertAuthorizedSender(event, windowManager)
      const downloadId = entityIdSchema.parse(rawDownloadId)
      const activeProfileId = profileService.getActiveProfile().id
      return downloadService.cancel(activeProfileId, downloadId)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.DOWNLOAD_OPEN_FILE,
    async (event, rawDownloadId: unknown): Promise<DownloadActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const downloadId = entityIdSchema.parse(rawDownloadId)
      const activeProfileId = profileService.getActiveProfile().id
      return downloadService.openFile(activeProfileId, downloadId)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.DOWNLOAD_SHOW_IN_FOLDER,
    async (event, rawDownloadId: unknown): Promise<DownloadActionResult> => {
      assertAuthorizedSender(event, windowManager)
      const downloadId = entityIdSchema.parse(rawDownloadId)
      const activeProfileId = profileService.getActiveProfile().id
      return downloadService.showInFolder(activeProfileId, downloadId)
    }
  )

  ipcMain.handle(IPC_INVOKE.DOWNLOAD_CLEAR_COMPLETED, async (event): Promise<void> => {
    assertAuthorizedSender(event, windowManager)
    const activeProfileId = profileService.getActiveProfile().id
    await downloadService.clearCompleted(activeProfileId)
  })

  // === Fase 4: Permisos ===
  ipcMain.handle(
    IPC_INVOKE.PERMISSION_RESPOND,
    async (event, rawPayload: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const payload = respondPermissionPayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      await permissionService.respondToRequest(activeProfileId, payload)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.PERMISSION_SET_RULE,
    async (event, rawPayload: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const payload = setPermissionRulePayloadSchema.parse(rawPayload)
      const activeProfileId = profileService.getActiveProfile().id
      await permissionService.setRule(activeProfileId, payload)
    }
  )

  ipcMain.handle(
    IPC_INVOKE.PERMISSION_REMOVE_RULE,
    async (event, rawRuleId: unknown): Promise<void> => {
      assertAuthorizedSender(event, windowManager)
      const ruleId = entityIdSchema.parse(rawRuleId)
      const activeProfileId = profileService.getActiveProfile().id
      await permissionService.removeRule(activeProfileId, ruleId)
    }
  )

  return (): void => {
    for (const channel of channels) {
      ipcMain.removeHandler(channel)
    }
  }
}
