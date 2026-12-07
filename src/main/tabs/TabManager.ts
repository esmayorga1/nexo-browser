import { Menu, MenuItem, WebContentsView, type BaseWindow, type WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import {
  GROUP_COLORS,
  INTERNAL_NEWTAB_URL,
  MAX_CLOSED_TABS_STACK,
  MAX_GROUPS_PER_WORKSPACE,
  TOPBAR_HEIGHT
} from '@shared/constants'
import type {
  CreateTabGroupPayload,
  CreateTabPayload,
  DeleteTabGroupPayload,
  MemoryStats,
  MoveTabPayload,
  NavigationResult,
  TabGroupActionResult,
  TabGroupState,
  TabState,
  TabSwitcherItem,
  UpdateTabGroupPayload,
  ViewportBounds
} from '@shared/types'
import { doesTabUrlMatchFavorite, type FavoriteShortcut } from '@shared/favorites'
import {
  isAllowedRemoteUrl,
  isInternalUrl,
  isSafeNavigationTarget,
  resolveOmniboxInput
} from '@shared/url'
import { clampViewportBounds } from '@shared/validation'
import type { AppConfigService } from '../config/AppConfigService'
import type { ChromeExtensionsRuntime } from '../extensions/ChromeExtensionsRuntime'
import {
  attachBrowserShortcuts,
  attachNavigationGuards,
  type BrowserShortcutCallbacks
} from '../navigation/NavigationPolicy'
import type {
  PersistedProfileSession,
  PersistedTabGroupRecord,
  PersistedTabRecord
} from '../persistence/StoragePort'
import type { ProfileSessionService } from '../profiles/ProfileSessionService'
import type { MainWindowManager } from '../window/MainWindowManager'
import type { WorkspaceService } from '../workspaces/WorkspaceService'
import {
  isTabEligibleForAutoSuspend,
  isTabEligibleForManualSuspend,
  type TabSuspensionCandidate
} from './memorySaver'

const DEFAULT_NEWTAB_TITLE = 'Nueva pestaña'
const ERR_ABORTED = -3

interface ManagedTab {
  state: TabState
  view: WebContentsView | null
  isAttached: boolean
  isPendingRestore: boolean
}

interface ClosedTabEntry {
  url: string
  title: string
  groupId: string | null
  isPinned: boolean
  closedAt: number
}

export interface TabManagerDependencies {
  windowManager: MainWindowManager
  profileService: ProfileSessionService
  workspaceService: WorkspaceService
  configService: AppConfigService
  shortcutCallbacks: BrowserShortcutCallbacks
  onStateChanged: () => void
  onHistoryVisit?: (
    profileId: string,
    visit: { url: string; title: string; favicon: string | null }
  ) => void
  onRequestSaveTool?: () => void
}

function makeWorkspaceKey(profileId: string, workspaceId: string): string {
  return `${profileId}:${workspaceId}`
}

function compareManagedTabs(a: ManagedTab, b: ManagedTab): number {
  if (a.state.isPinned !== b.state.isPinned) {
    return a.state.isPinned ? -1 : 1
  }
  if (a.state.order !== b.state.order) {
    return a.state.order - b.state.order
  }
  return a.state.createdAt - b.state.createdAt
}

/**
 * Orquesta el ciclo de vida de pestañas reales (WebContentsView), grupos, fijado,
 * espacios de trabajo, pila de pestañas cerradas y restauración perezosa por perfil.
 */
export class TabManager {
  private readonly tabsByProfile = new Map<string, ManagedTab[]>()
  private readonly groupsByProfile = new Map<string, TabGroupState[]>()
  private readonly activeTabIdByWorkspace = new Map<string, string | null>()
  private readonly mruTabIdsByWorkspace = new Map<string, string[]>()
  private readonly closedTabsByWorkspace = new Map<string, ClosedTabEntry[]>()
  private readonly tabThumbnails = new Map<string, string>()
  private readonly thumbnailTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly restoredProfiles = new Set<string>()
  private lastViewportBounds: ViewportBounds | null = null
  private isOverlayVisible = false
  private isTabSwitcherOverlayVisible = false
  private chromeExtensionsRuntime: ChromeExtensionsRuntime | null = null
  private isAllowedExtensionUrlFn: ((profileId: string, url: string) => boolean) | null = null

  constructor(private readonly deps: TabManagerDependencies) {}

  public setChromeExtensionsRuntime(
    runtime: ChromeExtensionsRuntime,
    isAllowedExtensionUrl: (profileId: string, url: string) => boolean
  ): void {
    this.chromeExtensionsRuntime = runtime
    this.isAllowedExtensionUrlFn = isAllowedExtensionUrl
  }

  /**
   * Crea una pestaña con WebContentsView real solicitada por una extensión instalada
   * (chrome.tabs.create / chrome.runtime.openOptionsPage), permitiendo tanto URLs http(s)
   * como páginas chrome-extension:// de extensiones cargadas en ese perfil.
   */
  public createTabForExtension(
    profileId: string,
    options: { url?: string; active?: boolean }
  ): { webContents: WebContents; window: BaseWindow } | null {
    const mainWindow = this.deps.windowManager.getWindow()
    if (!mainWindow || mainWindow.isDestroyed()) {
      return null
    }

    const rawUrl = options.url?.trim()
    const isExtensionPage = Boolean(
      rawUrl && this.isAllowedExtensionUrlFn?.(profileId, rawUrl)
    )
    const isRemote = Boolean(rawUrl && isAllowedRemoteUrl(rawUrl))
    const targetUrl = isExtensionPage || isRemote ? rawUrl! : 'about:blank'

    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const profileTabs = this.getOrCreateProfileTabs(profileId)
    const workspaceTabs = this.getWorkspaceTabsSorted(profileId, workspaceId)

    const managedTab: ManagedTab = {
      state: {
        id: randomUUID(),
        profileId,
        workspaceId,
        groupId: null,
        title: isExtensionPage ? 'Extensión' : targetUrl === 'about:blank' ? DEFAULT_NEWTAB_TITLE : targetUrl,
        url: targetUrl,
        favicon: null,
        isLoading: targetUrl !== 'about:blank',
        canGoBack: false,
        canGoForward: false,
        isInternal: false,
        isPinned: false,
        isSuspended: false,
        lastActiveAt: Date.now(),
        order: workspaceTabs.length,
        loadError: null,
        createdAt: Date.now()
      },
      view: null,
      isAttached: false,
      isPendingRestore: false
    }

    profileTabs.push(managedTab)
    this.normalizeWorkspaceTabOrders(profileId, workspaceId)

    if (options.active !== false || this.getActiveTabIdFor(profileId, workspaceId) === null) {
      this.setActiveTabIdFor(profileId, workspaceId, managedTab.state.id)
    }

    managedTab.view = this.createWebContentsView(managedTab)
    this.syncActiveViewAttachment()
    if (targetUrl !== 'about:blank') {
      void this.loadRemoteUrl(managedTab, targetUrl)
    }

    this.deps.onStateChanged()
    return {
      webContents: managedTab.view.webContents,
      window: mainWindow
    }
  }

  public activateTabByWebContents(profileId: string, webContents: WebContents): void {
    const profileTabs = this.tabsByProfile.get(profileId)
    const found = profileTabs?.find((item) => item.view?.webContents === webContents)
    if (!found) {
      return
    }
    this.setActiveTabIdFor(profileId, found.state.workspaceId, found.state.id)
    this.syncActiveViewAttachment()
    this.deps.onStateChanged()
  }

  public closeTabByWebContents(profileId: string, webContents: WebContents): void {
    const profileTabs = this.tabsByProfile.get(profileId)
    const found = profileTabs?.find((item) => item.view?.webContents === webContents)
    if (!found) {
      return
    }
    if (
      profileId === this.getActiveProfileId() &&
      found.state.workspaceId === this.deps.workspaceService.getActiveWorkspaceId(profileId)
    ) {
      this.closeTab(found.state.id)
      return
    }
    const rawIndex = profileTabs!.indexOf(found)
    if (rawIndex !== -1) {
      profileTabs!.splice(rawIndex, 1)
    }
    this.destroyTabView(found)
    this.deps.onStateChanged()
  }

  public setOverlayVisible(visible: boolean): void {
    if (this.isOverlayVisible === visible) {
      return
    }
    this.isOverlayVisible = visible
    this.syncActiveViewAttachment()
  }

  public setSwitcherOverlayVisible(visible: boolean): void {
    if (this.isTabSwitcherOverlayVisible === visible) {
      return
    }
    this.isTabSwitcherOverlayVisible = visible
    this.syncActiveViewAttachment()
  }

  /**
   * Devuelve las pestañas del espacio de trabajo activo ordenadas por uso más reciente (MRU),
   * donde la posición 0 es siempre la pestaña activa y la posición 1 la última usada antes de ella.
   */
  public getActiveWorkspaceTabsByMru(): TabSwitcherItem[] {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const wsKey = makeWorkspaceKey(profileId, workspaceId)
    const groups = this.getWorkspaceGroupsSorted(profileId, workspaceId)
    const groupById = new Map(groups.map((group) => [group.id, group]))
    const hiddenGroupIds = new Set(
      groups.filter((group) => group.isHidden).map((group) => group.id)
    )
    const workspaceTabs = this.getWorkspaceTabsSorted(profileId, workspaceId).filter(
      (tab) => tab.state.isPinned || tab.state.groupId === null || !hiddenGroupIds.has(tab.state.groupId)
    )

    const mruIds = this.mruTabIdsByWorkspace.get(wsKey) ?? []
    const activeTabId = this.getActiveTabIdFor(profileId, workspaceId)
    const tabById = new Map(workspaceTabs.map((tab) => [tab.state.id, tab]))

    const ordered: ManagedTab[] = []
    const added = new Set<string>()

    if (activeTabId) {
      const active = tabById.get(activeTabId)
      if (active) {
        ordered.push(active)
        added.add(active.state.id)
      }
    }

    for (const id of mruIds) {
      if (added.has(id)) continue
      const match = tabById.get(id)
      if (match) {
        ordered.push(match)
        added.add(id)
      }
    }

    for (const tab of workspaceTabs) {
      if (!added.has(tab.state.id)) {
        ordered.push(tab)
        added.add(tab.state.id)
      }
    }

    return ordered.map((tab) => {
      const group = tab.state.groupId ? groupById.get(tab.state.groupId) ?? null : null
      return {
        id: tab.state.id,
        title: tab.state.title,
        url: tab.state.url,
        favicon: tab.state.favicon,
        thumbnailDataUrl: this.tabThumbnails.get(tab.state.id) ?? null,
        groupName: group?.name ?? null,
        groupColor: group?.color ?? null,
        isPinned: tab.state.isPinned,
        isInternal: tab.state.isInternal,
        isPendingRestore: tab.isPendingRestore
      }
    })
  }

  /**
   * Captura una miniatura JPEG liviana de la pestaña si su WebContentsView está vivo y visible.
   */
  public async captureTabThumbnail(tabId: string): Promise<string | null> {
    const tab = this.findTabInActiveWorkspace(tabId)
    if (!tab || tab.state.isInternal || tab.state.loadError !== null || !this.isViewAlive(tab.view)) {
      return this.tabThumbnails.get(tabId) ?? null
    }

    if (!tab.isAttached) {
      return this.tabThumbnails.get(tabId) ?? null
    }

    try {
      const image = await tab.view.webContents.capturePage()
      if (image.isEmpty()) {
        return this.tabThumbnails.get(tabId) ?? null
      }
      const size = image.getSize()
      const resized =
        size.width > 360 ? image.resize({ width: 360, quality: 'good' }) : image
      const jpegBuffer = resized.toJPEG(74)
      if (jpegBuffer.length === 0) {
        return this.tabThumbnails.get(tabId) ?? null
      }
      const dataUrl = `data:image/jpeg;base64,${jpegBuffer.toString('base64')}`
      this.tabThumbnails.set(tabId, dataUrl)
      return dataUrl
    } catch {
      return this.tabThumbnails.get(tabId) ?? null
    }
  }

  public hasRestoredProfile(profileId: string): boolean {
    return this.restoredProfiles.has(profileId)
  }

  public getLoadedProfileIds(): string[] {
    return Array.from(this.restoredProfiles)
  }

  /**
   * Restaura la sesión persistida de un perfil aplicando carga perezosa:
   * las pestañas remotas se registran sin instanciar su WebContentsView hasta que se activan.
   */
  public restoreProfileSession(
    profileId: string,
    persisted: PersistedProfileSession | null
  ): void {
    // Limpiar vistas previas del perfil si las hubiera
    this.destroyProfileTabsInternal(profileId)
    this.restoredProfiles.add(profileId)

    const workspaces = this.deps.workspaceService.initializeProfileWorkspaces(
      profileId,
      persisted?.workspaces,
      persisted?.activeWorkspaceId
    )
    const validWorkspaceIds = new Set(workspaces.map((ws) => ws.id))

    // Restaurar grupos válidos agrupados por espacio
    const restoredGroups: TabGroupState[] = []
    const seenGroupIds = new Set<string>()
    const groupWorkspaceMap = new Map<string, string>()

    if (persisted?.groups) {
      const sortedGroups = [...persisted.groups].sort((a, b) => a.order - b.order)
      for (const group of sortedGroups) {
        if (!validWorkspaceIds.has(group.workspaceId) || seenGroupIds.has(group.id)) {
          continue
        }
        seenGroupIds.add(group.id)
        groupWorkspaceMap.set(group.id, group.workspaceId)
        restoredGroups.push({
          id: group.id,
          profileId,
          workspaceId: group.workspaceId,
          name: group.name,
          color: group.color,
          isCollapsed: group.isCollapsed,
          isHidden: Boolean(group.isHidden),
          order: group.order,
          createdAt: group.createdAt
        })
      }
    }

    this.groupsByProfile.set(profileId, restoredGroups)
    for (const ws of workspaces) {
      this.normalizeGroupOrders(profileId, ws.id)
    }

    // Restaurar pestañas válidas sin instanciar todavía sus WebContentsView (lazy restore)
    const restoredTabs: ManagedTab[] = []
    const seenTabIds = new Set<string>()

    if (persisted?.tabs) {
      const sortedTabs = [...persisted.tabs].sort((a, b) => a.order - b.order)
      for (const tab of sortedTabs) {
        if (!validWorkspaceIds.has(tab.workspaceId) || seenTabIds.has(tab.id)) {
          continue
        }
        seenTabIds.add(tab.id)

        const safeUrl = isSafeNavigationTarget(tab.url) ? tab.url : INTERNAL_NEWTAB_URL
        const isInternal = isInternalUrl(safeUrl)
        const safeTitle = isInternal
          ? DEFAULT_NEWTAB_TITLE
          : tab.title.trim() || safeUrl
        const safeFavicon =
          !isInternal && tab.favicon !== null && isAllowedRemoteUrl(tab.favicon)
            ? tab.favicon
            : null

        const isPinned = Boolean(tab.isPinned)
        const validGroupId =
          !isPinned &&
          tab.groupId !== null &&
          groupWorkspaceMap.get(tab.groupId) === tab.workspaceId
            ? tab.groupId
            : null

        restoredTabs.push({
          state: {
            id: tab.id,
            profileId,
            workspaceId: tab.workspaceId,
            groupId: validGroupId,
            title: safeTitle,
            url: safeUrl,
            favicon: safeFavicon,
            isLoading: false,
            canGoBack: false,
            canGoForward: false,
            isInternal,
            isPinned,
            isSuspended: false,
            lastActiveAt: tab.createdAt,
            order: tab.order,
            loadError: null,
            createdAt: tab.createdAt
          },
          view: null,
          isAttached: false,
          isPendingRestore: !isInternal
        })
      }
    }

    this.tabsByProfile.set(profileId, restoredTabs)

    // Normalizar orden y establecer pestaña activa por espacio
    const persistedActiveByWorkspace = new Map<string, string | null>()
    if (persisted?.workspaces) {
      for (const ws of persisted.workspaces) {
        persistedActiveByWorkspace.set(ws.id, ws.activeTabId)
      }
    }

    for (const ws of workspaces) {
      this.normalizeWorkspaceTabOrders(profileId, ws.id)
      const wsTabs = this.getWorkspaceTabsSorted(profileId, ws.id)
      const preferredTabId = persistedActiveByWorkspace.get(ws.id) ?? null
      const hasPreferred =
        preferredTabId !== null && wsTabs.some((t) => t.state.id === preferredTabId)

      if (hasPreferred) {
        this.setActiveTabIdFor(profileId, ws.id, preferredTabId)
      } else if (wsTabs.length > 0) {
        this.setActiveTabIdFor(profileId, ws.id, wsTabs[0].state.id)
      } else {
        this.setActiveTabIdFor(profileId, ws.id, null)
      }
    }

    // Garantizar al menos una pestaña en el espacio activo
    const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const activeWorkspaceTabs = this.getWorkspaceTabsSorted(profileId, activeWorkspaceId)
    if (activeWorkspaceTabs.length === 0) {
      const initialTab = this.createInternalNewTab(profileId, activeWorkspaceId)
      restoredTabs.push(initialTab)
      this.normalizeWorkspaceTabOrders(profileId, activeWorkspaceId)
      this.setActiveTabIdFor(profileId, activeWorkspaceId, initialTab.state.id)
    }

    // Si es el perfil activo, materializar únicamente la pestaña activa
    if (profileId === this.getActiveProfileId()) {
      const activeTab = this.getActiveManagedTab()
      if (activeTab) {
        this.materializeTabIfPending(activeTab)
      }
      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
    }
  }

  public createTab(payload?: CreateTabPayload): TabState {
    const profile = this.deps.profileService.getActiveProfile()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profile.id)
    const profileTabs = this.getOrCreateProfileTabs(profile.id)

    let targetUrl = INTERNAL_NEWTAB_URL
    let isInternal = true

    if (payload?.url && payload.url.trim().length > 0) {
      const resolution = resolveOmniboxInput(
        payload.url,
        this.deps.profileService.getActiveSearchEngineUrl()
      )
      if (resolution.ok) {
        targetUrl = resolution.url
        isInternal = resolution.kind === 'internal'
      }
    }

    const isPinned = Boolean(payload?.isPinned)
    let groupId: string | null = null
    if (!isPinned && payload?.groupId) {
      const validGroup = this.findGroupInWorkspace(profile.id, workspaceId, payload.groupId)
      if (validGroup) {
        groupId = validGroup.id
      }
    }

    const workspaceTabs = this.getWorkspaceTabsSorted(profile.id, workspaceId)
    const managedTab: ManagedTab = {
      state: {
        id: randomUUID(),
        profileId: profile.id,
        workspaceId,
        groupId,
        title: isInternal ? DEFAULT_NEWTAB_TITLE : targetUrl,
        url: targetUrl,
        favicon: null,
        isLoading: !isInternal,
        canGoBack: false,
        canGoForward: false,
        isInternal,
        isPinned,
        isSuspended: false,
        lastActiveAt: Date.now(),
        order: workspaceTabs.length,
        loadError: null,
        createdAt: Date.now()
      },
      view: null,
      isAttached: false,
      isPendingRestore: false
    }

    profileTabs.push(managedTab)
    this.normalizeWorkspaceTabOrders(profile.id, workspaceId)

    const currentActiveTabId = this.getActiveTabIdFor(profile.id, workspaceId)
    const shouldActivate = payload?.activate !== false || currentActiveTabId === null
    if (shouldActivate) {
      this.setActiveTabIdFor(profile.id, workspaceId, managedTab.state.id)
    }

    if (!isInternal && isAllowedRemoteUrl(targetUrl)) {
      managedTab.view = this.createWebContentsView(managedTab)
      this.syncActiveViewAttachment()
      void this.loadRemoteUrl(managedTab, targetUrl)
    } else {
      this.syncActiveViewAttachment()
    }

    this.deps.onStateChanged()
    return this.cloneTabState(managedTab.state)
  }

  /**
   * Abre o enfoca una pestaña asociada a un Favorito estilo Arc dentro del espacio de trabajo activo:
   * 1. Si ya existe una pestaña vinculada por favoriteId, la enfoca (inmune a redirecciones SSO).
   * 2. Si existe una pestaña coincidente por URL, la vincula y enfoca sin duplicar.
   * 3. Si la pestaña activa actual es una "Nueva pestaña" vacía, la reutiliza en vez de abrir otra.
   * 4. Si no, crea una pestaña fijada vinculada al favorito.
   */
  public openOrFocusFavorite(favorite: FavoriteShortcut, forceNewTab = false): TabState {
    const profileId = this.getActiveProfileId()
    const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const profileTabs = this.getOrCreateProfileTabs(profileId)

    if (!forceNewTab) {
      const linked = profileTabs.find(
        (tab) => tab.state.workspaceId === activeWorkspaceId && tab.state.favoriteId === favorite.id
      )
      if (linked) {
        this.activateTab(linked.state.id)
        return this.cloneTabState(linked.state)
      }

      const inActiveWorkspace = profileTabs.find(
        (tab) =>
          tab.state.workspaceId === activeWorkspaceId &&
          !tab.state.isInternal &&
          doesTabUrlMatchFavorite(tab.state.url, favorite.url)
      )
      if (inActiveWorkspace) {
        inActiveWorkspace.state.favoriteId = favorite.id
        inActiveWorkspace.state.isPinned = true
        inActiveWorkspace.state.groupId = null
        this.normalizeWorkspaceTabOrders(profileId, activeWorkspaceId)
        this.activateTab(inActiveWorkspace.state.id)
        return this.cloneTabState(inActiveWorkspace.state)
      }

      // Reutilizar la pestaña activa actual si es una "Nueva pestaña" vacía
      const activeTabId = this.getActiveTabIdFor(profileId, activeWorkspaceId)
      const activeManaged = activeTabId
        ? profileTabs.find((tab) => tab.state.id === activeTabId)
        : undefined
      if (
        activeManaged &&
        activeManaged.state.isInternal &&
        activeManaged.state.url === INTERNAL_NEWTAB_URL &&
        !activeManaged.state.isPinned &&
        activeManaged.state.groupId === null &&
        !activeManaged.state.favoriteId
      ) {
        activeManaged.state.favoriteId = favorite.id
        activeManaged.state.isPinned = true
        this.normalizeWorkspaceTabOrders(profileId, activeWorkspaceId)
        void this.navigateTab(activeManaged.state.id, favorite.url)
        return this.cloneTabState(activeManaged.state)
      }
    }

    const created = this.createTab({
      url: favorite.url,
      activate: true,
      isPinned: !forceNewTab
    })
    if (!forceNewTab) {
      const createdManaged = profileTabs.find((t) => t.state.id === created.id)
      if (createdManaged) {
        createdManaged.state.favoriteId = favorite.id
        this.deps.onStateChanged()
        return this.cloneTabState(createdManaged.state)
      }
    }
    return created
  }

  public getPinnedTabUrlsForProfile(profileId: string): string[] {
    const profileTabs = this.tabsByProfile.get(profileId) ?? []
    return profileTabs
      .filter((tab) => tab.state.isPinned && !tab.state.isInternal && isAllowedRemoteUrl(tab.state.url))
      .map((tab) => tab.state.url)
  }

  public closeTab(tabId: string): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const profileTabs = this.getOrCreateProfileTabs(profileId)

    const workspaceTabsBefore = this.getWorkspaceTabsSorted(profileId, workspaceId)
    const visualIndex = workspaceTabsBefore.findIndex((item) => item.state.id === tabId)
    if (visualIndex === -1) {
      return
    }

    // Si es la única pestaña del espacio y ya es una Nueva pestaña vacía, mantenerla abierta sin cerrar el navegador
    const targetBefore = workspaceTabsBefore[visualIndex]
    if (
      workspaceTabsBefore.length === 1 &&
      targetBefore.state.isInternal &&
      targetBefore.state.url === INTERNAL_NEWTAB_URL
    ) {
      return
    }

    const rawIndex = profileTabs.findIndex((item) => item.state.id === tabId)
    if (rawIndex === -1) {
      return
    }

    const [removed] = profileTabs.splice(rawIndex, 1)

    // Apilar pestañas cerradas con URL remota para poder reabrirlas con Ctrl+Shift+T
    if (!removed.state.isInternal && isAllowedRemoteUrl(removed.state.url)) {
      const wsKey = makeWorkspaceKey(profileId, workspaceId)
      const stack = this.closedTabsByWorkspace.get(wsKey) ?? []
      stack.push({
        url: removed.state.url,
        title: removed.state.title,
        groupId: removed.state.groupId,
        isPinned: removed.state.isPinned,
        closedAt: Date.now()
      })
      if (stack.length > MAX_CLOSED_TABS_STACK) {
        stack.splice(0, stack.length - MAX_CLOSED_TABS_STACK)
      }
      this.closedTabsByWorkspace.set(wsKey, stack)
    }

    this.destroyTabView(removed)
    this.removeTabFromMru(profileId, workspaceId, removed.state.id)
    this.clearTabThumbnail(removed.state.id)
    this.normalizeWorkspaceTabOrders(profileId, workspaceId)

    const remainingWorkspaceTabs = this.getWorkspaceTabsSorted(profileId, workspaceId)
    if (remainingWorkspaceTabs.length === 0) {
      this.setActiveTabIdFor(profileId, workspaceId, null)
      this.createTab({ url: INTERNAL_NEWTAB_URL, activate: true })
      return
    }

    if (this.getActiveTabIdFor(profileId, workspaceId) === tabId) {
      const nextIndex = Math.min(visualIndex, remainingWorkspaceTabs.length - 1)
      const nextTab = remainingWorkspaceTabs[nextIndex]
      this.setActiveTabIdFor(profileId, workspaceId, nextTab.state.id)
      this.materializeTabIfPending(nextTab)
    }

    this.syncActiveViewAttachment()
    this.deps.onStateChanged()
  }

  public reopenLastClosedTab(): TabState | null {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const wsKey = makeWorkspaceKey(profileId, workspaceId)
    const stack = this.closedTabsByWorkspace.get(wsKey)

    if (!stack || stack.length === 0) {
      return null
    }

    const lastClosed = stack.pop()!
    if (!isAllowedRemoteUrl(lastClosed.url)) {
      return null
    }

    const validGroupId =
      !lastClosed.isPinned &&
      lastClosed.groupId !== null &&
      Boolean(this.findGroupInWorkspace(profileId, workspaceId, lastClosed.groupId))
        ? lastClosed.groupId
        : null

    return this.createTab({
      url: lastClosed.url,
      activate: true,
      isPinned: lastClosed.isPinned,
      groupId: validGroupId
    })
  }

  public activateTab(tabId: string): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const target = this.findTabInWorkspace(profileId, workspaceId, tabId)
    if (!target) {
      return
    }

    const changed = this.getActiveTabIdFor(profileId, workspaceId) !== tabId
    const wasPending = target.isPendingRestore

    this.setActiveTabIdFor(profileId, workspaceId, tabId)
    this.materializeTabIfPending(target)
    this.syncActiveViewAttachment()

    if (changed || wasPending) {
      this.deps.onStateChanged()
    }
  }

  public activateTabByPosition(position: number): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const workspaceTabs = this.getWorkspaceTabsSorted(profileId, workspaceId)
    if (workspaceTabs.length === 0) {
      return
    }

    if (position === 9) {
      this.activateTab(workspaceTabs[workspaceTabs.length - 1].state.id)
      return
    }

    const index = position - 1
    if (index >= 0 && index < workspaceTabs.length) {
      this.activateTab(workspaceTabs[index].state.id)
    }
  }

  public activateRelativeTab(delta: number): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const workspaceTabs = this.getWorkspaceTabsSorted(profileId, workspaceId)
    if (workspaceTabs.length <= 1) {
      return
    }

    const activeTabId = this.getActiveTabIdFor(profileId, workspaceId)
    const currentIndex = workspaceTabs.findIndex((item) => item.state.id === activeTabId)
    const baseIndex = currentIndex === -1 ? 0 : currentIndex
    const nextIndex =
      (((baseIndex + delta) % workspaceTabs.length) + workspaceTabs.length) %
      workspaceTabs.length
    this.activateTab(workspaceTabs[nextIndex].state.id)
  }

  public async navigateTab(tabId: string, rawInput: string): Promise<NavigationResult> {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const tab = this.findTabInWorkspace(profileId, workspaceId, tabId)
    if (!tab) {
      return { ok: false, error: 'No se encontró la pestaña solicitada en el espacio activo.' }
    }

    const resolution = resolveOmniboxInput(
      rawInput,
      this.deps.profileService.getActiveSearchEngineUrl()
    )
    if (!resolution.ok) {
      return { ok: false, error: resolution.reason }
    }

    tab.isPendingRestore = false
    tab.state.isSuspended = false
    tab.state.lastActiveAt = Date.now()

    if (resolution.kind === 'internal' || isInternalUrl(resolution.url)) {
      this.destroyTabView(tab)
      tab.state.url = INTERNAL_NEWTAB_URL
      tab.state.title = DEFAULT_NEWTAB_TITLE
      tab.state.favicon = null
      tab.state.isLoading = false
      tab.state.canGoBack = false
      tab.state.canGoForward = false
      tab.state.isInternal = true
      tab.state.loadError = null

      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
      return { ok: true, normalizedUrl: INTERNAL_NEWTAB_URL }
    }

    if (!isAllowedRemoteUrl(resolution.url)) {
      return { ok: false, error: 'La URL de destino no está permitida por seguridad.' }
    }

    tab.state.isInternal = false
    tab.state.loadError = null
    tab.state.url = resolution.url
    tab.state.isLoading = true
    if (tab.state.title === DEFAULT_NEWTAB_TITLE) {
      tab.state.title = resolution.url
    }

    if (!this.isViewAlive(tab.view)) {
      tab.view = this.createWebContentsView(tab)
    }

    this.syncActiveViewAttachment()
    this.deps.onStateChanged()

    void this.loadRemoteUrl(tab, resolution.url)
    return { ok: true, normalizedUrl: resolution.url }
  }

  public goBack(tabId: string): void {
    const tab = this.findTabInActiveWorkspace(tabId)
    if (!tab || !this.isViewAlive(tab.view)) {
      return
    }
    if (!tab.view.webContents.navigationHistory.canGoBack()) {
      return
    }

    if (tab.state.loadError !== null) {
      tab.state.loadError = null
      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
    }

    tab.view.webContents.navigationHistory.goBack()
  }

  public goForward(tabId: string): void {
    const tab = this.findTabInActiveWorkspace(tabId)
    if (!tab || !this.isViewAlive(tab.view)) {
      return
    }
    if (!tab.view.webContents.navigationHistory.canGoForward()) {
      return
    }

    if (tab.state.loadError !== null) {
      tab.state.loadError = null
      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
    }

    tab.view.webContents.navigationHistory.goForward()
  }

  public reloadTab(tabId: string): void {
    const tab = this.findTabInActiveWorkspace(tabId)
    if (!tab || tab.state.isInternal) {
      return
    }

    if (tab.isPendingRestore) {
      this.materializeTabIfPending(tab)
      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
      return
    }

    if (tab.state.loadError !== null) {
      tab.state.loadError = null
      tab.state.isLoading = true
      if (!this.isViewAlive(tab.view)) {
        tab.view = this.createWebContentsView(tab)
      }
      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
      if (isAllowedRemoteUrl(tab.state.url)) {
        void this.loadRemoteUrl(tab, tab.state.url)
      }
      return
    }

    if (this.isViewAlive(tab.view)) {
      tab.view.webContents.reload()
    }
  }

  public stopTab(tabId: string): void {
    const tab = this.findTabInActiveWorkspace(tabId)
    if (!tab || !this.isViewAlive(tab.view)) {
      return
    }
    tab.view.webContents.stop()
    tab.state.isLoading = false
    this.syncHistoryFlags(tab)
    this.deps.onStateChanged()
  }

  /**
   * Abre o cierra las Herramientas para desarrolladores (DevTools / Consola) de la pestaña activa.
   */
  public toggleActiveTabDevTools(focusOnly = false): void {
    const activeTab = this.getActiveManagedTab()
    if (!activeTab || !this.isViewAlive(activeTab.view)) {
      return
    }
    const wc = activeTab.view.webContents
    if (wc.isDevToolsOpened()) {
      if (focusOnly) {
        wc.devToolsWebContents?.focus()
      } else {
        wc.closeDevTools()
      }
      return
    }
    wc.openDevTools({ mode: 'detach', activate: true })
  }

  public togglePinTab(tabId: string): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const tab = this.findTabInWorkspace(profileId, workspaceId, tabId)
    if (!tab) {
      return
    }

    const nextPinned = !tab.state.isPinned
    tab.state.isPinned = nextPinned
    if (nextPinned) {
      tab.state.groupId = null
    }

    this.normalizeWorkspaceTabOrders(profileId, workspaceId)
    this.deps.onStateChanged()
  }

  public moveTab(payload: MoveTabPayload): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const tab = this.findTabInWorkspace(profileId, workspaceId, payload.tabId)
    if (!tab) {
      return
    }

    let nextPinned = tab.state.isPinned
    let nextGroupId = tab.state.groupId

    if (payload.targetPinned !== undefined) {
      nextPinned = payload.targetPinned
    } else if (typeof payload.targetGroupId === 'string') {
      nextPinned = false
    }

    if (nextPinned) {
      nextGroupId = null
    } else if (payload.targetGroupId !== undefined) {
      if (payload.targetGroupId === null) {
        nextGroupId = null
      } else {
        const validGroup = this.findGroupInWorkspace(profileId, workspaceId, payload.targetGroupId)
        if (!validGroup) {
          return
        }
        nextGroupId = validGroup.id
      }
    }

    const workspaceTabs = this.getWorkspaceTabsSorted(profileId, workspaceId).filter(
      (item) => item.state.id !== tab.state.id
    )

    tab.state.isPinned = nextPinned
    tab.state.groupId = nextGroupId
    if (payload.favoriteId !== undefined) {
      tab.state.favoriteId = payload.favoriteId
    }

    const pinnedTabs = workspaceTabs.filter((item) => item.state.isPinned)
    const groups = this.getWorkspaceGroupsSorted(profileId, workspaceId)
    const groupedBuckets = new Map<string, ManagedTab[]>()
    for (const group of groups) {
      groupedBuckets.set(
        group.id,
        workspaceTabs.filter((item) => !item.state.isPinned && item.state.groupId === group.id)
      )
    }
    const ungroupedTabs = workspaceTabs.filter(
      (item) => !item.state.isPinned && item.state.groupId === null
    )

    const targetBucket = nextPinned
      ? pinnedTabs
      : nextGroupId !== null
        ? (groupedBuckets.get(nextGroupId) ?? ungroupedTabs)
        : ungroupedTabs

    const insertIndex =
      payload.targetIndex === undefined
        ? targetBucket.length
        : Math.max(0, Math.min(payload.targetIndex, targetBucket.length))

    targetBucket.splice(insertIndex, 0, tab)

    let cursor = 0
    for (const item of pinnedTabs) {
      item.state.order = cursor++
    }
    for (const group of groups) {
      const bucket = groupedBuckets.get(group.id) ?? []
      for (const item of bucket) {
        item.state.order = cursor++
      }
    }
    for (const item of ungroupedTabs) {
      item.state.order = cursor++
    }

    this.deps.onStateChanged()
  }

  public createGroup(payload: CreateTabGroupPayload): TabGroupActionResult {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const profileGroups = this.getOrCreateProfileGroups(profileId)
    const workspaceGroups = this.getWorkspaceGroupsSorted(profileId, workspaceId)

    if (workspaceGroups.length >= MAX_GROUPS_PER_WORKSPACE) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_GROUPS_PER_WORKSPACE} grupos en este espacio.`
      }
    }

    const trimmedName = payload.name.trim()
    if (trimmedName.length === 0) {
      return {
        ok: false,
        error: 'El nombre del grupo no puede estar vacío.'
      }
    }

    const duplicate = workspaceGroups.some(
      (group) => group.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (duplicate) {
      return {
        ok: false,
        error: 'Ya existe un grupo con ese nombre en este espacio.'
      }
    }

    const id = this.generateUniqueGroupId(profileGroups)
    const newGroup: TabGroupState = {
      id,
      profileId,
      workspaceId,
      name: trimmedName,
      color: payload.color ?? GROUP_COLORS[workspaceGroups.length % GROUP_COLORS.length],
      isCollapsed: false,
      isHidden: false,
      order: workspaceGroups.length,
      createdAt: Date.now()
    }

    profileGroups.push(newGroup)
    this.normalizeGroupOrders(profileId, workspaceId)

    if (payload.tabId) {
      const targetTab = this.findTabInWorkspace(profileId, workspaceId, payload.tabId)
      if (targetTab) {
        targetTab.state.isPinned = false
        targetTab.state.groupId = newGroup.id
        this.normalizeWorkspaceTabOrders(profileId, workspaceId)
      }
    }

    this.deps.onStateChanged()
    return {
      ok: true,
      group: { ...newGroup }
    }
  }

  public updateGroup(payload: UpdateTabGroupPayload): TabGroupActionResult {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const target = this.findGroupInWorkspace(profileId, workspaceId, payload.groupId)
    if (!target) {
      return {
        ok: false,
        error: 'No se encontró el grupo especificado en el espacio activo.'
      }
    }

    if (payload.name !== undefined) {
      const trimmedName = payload.name.trim()
      if (trimmedName.length === 0) {
        return {
          ok: false,
          error: 'El nombre del grupo no puede estar vacío.'
        }
      }

      const workspaceGroups = this.getWorkspaceGroupsSorted(profileId, workspaceId)
      const duplicate = workspaceGroups.some(
        (group) =>
          group.id !== target.id &&
          group.name.trim().toLowerCase() === trimmedName.toLowerCase()
      )
      if (duplicate) {
        return {
          ok: false,
          error: 'Ya existe otro grupo con ese nombre en este espacio.'
        }
      }

      target.name = trimmedName
    }

    if (payload.color !== undefined) {
      target.color = payload.color
    }

    if (payload.isCollapsed !== undefined) {
      target.isCollapsed = payload.isCollapsed
    }

    if (payload.isHidden !== undefined && target.isHidden !== payload.isHidden) {
      target.isHidden = payload.isHidden

      if (target.isHidden) {
        const activeTabId = this.getActiveTabIdFor(profileId, workspaceId)
        const activeTab = activeTabId
          ? this.findTabInWorkspace(profileId, workspaceId, activeTabId)
          : undefined

        // Si la pestaña activa pertenecía a la colección recién ocultada, saltar a una pestaña visible
        if (activeTab && activeTab.state.groupId === target.id && !activeTab.state.isPinned) {
          const hiddenGroupIds = new Set(
            this.getWorkspaceGroupsSorted(profileId, workspaceId)
              .filter((group) => group.isHidden)
              .map((group) => group.id)
          )
          const visibleTabs = this.getWorkspaceTabsSorted(profileId, workspaceId).filter(
            (tab) =>
              tab.state.isPinned ||
              tab.state.groupId === null ||
              !hiddenGroupIds.has(tab.state.groupId)
          )
          if (visibleTabs.length > 0) {
            const wsKey = makeWorkspaceKey(profileId, workspaceId)
            const mruIds = this.mruTabIdsByWorkspace.get(wsKey) ?? []
            const visibleById = new Map(visibleTabs.map((tab) => [tab.state.id, tab]))
            const fallbackTab =
              mruIds.map((id) => visibleById.get(id)).find(Boolean) ?? visibleTabs[0]
            this.setActiveTabIdFor(profileId, workspaceId, fallbackTab.state.id)
            this.materializeTabIfPending(fallbackTab)
          } else {
            this.setActiveTabIdFor(profileId, workspaceId, null)
          }
          this.syncActiveViewAttachment()
        }
      }
    }

    this.deps.onStateChanged()
    return {
      ok: true,
      group: { ...target }
    }
  }

  public toggleGroupCollapse(groupId: string): void {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const target = this.findGroupInWorkspace(profileId, workspaceId, groupId)
    if (!target) {
      return
    }

    target.isCollapsed = !target.isCollapsed
    this.deps.onStateChanged()
  }

  public deleteGroup(payload: DeleteTabGroupPayload): TabGroupActionResult {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const profileGroups = this.getOrCreateProfileGroups(profileId)

    const groupIndex = profileGroups.findIndex(
      (group) => group.id === payload.groupId && group.workspaceId === workspaceId
    )
    if (groupIndex === -1) {
      return {
        ok: false,
        error: 'No se encontró el grupo que intentas eliminar.'
      }
    }

    const [removedGroup] = profileGroups.splice(groupIndex, 1)
    this.normalizeGroupOrders(profileId, workspaceId)

    const profileTabs = this.getOrCreateProfileTabs(profileId)
    const groupTabs = profileTabs.filter(
      (tab) => tab.state.workspaceId === workspaceId && tab.state.groupId === removedGroup.id
    )

    if (payload.closeTabs === true) {
      const activeTabId = this.getActiveTabIdFor(profileId, workspaceId)
      const closedActive = groupTabs.some((tab) => tab.state.id === activeTabId)

      for (const tab of groupTabs) {
        this.destroyTabView(tab)
        const idx = profileTabs.indexOf(tab)
        if (idx !== -1) {
          profileTabs.splice(idx, 1)
        }
      }

      this.normalizeWorkspaceTabOrders(profileId, workspaceId)
      const remaining = this.getWorkspaceTabsSorted(profileId, workspaceId)

      if (remaining.length === 0) {
        const freshTab = this.createInternalNewTab(profileId, workspaceId)
        profileTabs.push(freshTab)
        this.normalizeWorkspaceTabOrders(profileId, workspaceId)
        this.setActiveTabIdFor(profileId, workspaceId, freshTab.state.id)
      } else if (closedActive) {
        this.setActiveTabIdFor(profileId, workspaceId, remaining[0].state.id)
        this.materializeTabIfPending(remaining[0])
      }
    } else {
      for (const tab of groupTabs) {
        tab.state.groupId = null
      }
      this.normalizeWorkspaceTabOrders(profileId, workspaceId)
    }

    this.syncActiveViewAttachment()
    this.deps.onStateChanged()

    return {
      ok: true,
      group: { ...removedGroup }
    }
  }

  public setViewportBounds(bounds: ViewportBounds): void {
    this.lastViewportBounds = { ...bounds }
    this.reapplyActiveBounds()
  }

  public reapplyActiveBounds(ignoreCachedBounds = false): void {
    const mainWindow = this.deps.windowManager.getWindow()
    if (!mainWindow || mainWindow.isDestroyed()) {
      return
    }

    if (ignoreCachedBounds) {
      this.lastViewportBounds = null
    }

    const activeTab = this.getActiveManagedTab()
    if (!activeTab?.isAttached || !this.isViewAlive(activeTab.view)) {
      return
    }

    const { width: contentW, height: contentH } = this.deps.windowManager.getContentSize()
    const rawBounds = this.lastViewportBounds ?? this.computeFallbackBounds(contentW, contentH)
    const clamped = clampViewportBounds(rawBounds, contentW, contentH)
    activeTab.view.setBounds(clamped)
  }

  public handleWorkspaceSwitched(workspaceId: string): void {
    const profileId = this.getActiveProfileId()
    const wsTabs = this.getWorkspaceTabsSorted(profileId, workspaceId)

    if (wsTabs.length === 0) {
      const profileTabs = this.getOrCreateProfileTabs(profileId)
      const freshTab = this.createInternalNewTab(profileId, workspaceId)
      profileTabs.push(freshTab)
      this.normalizeWorkspaceTabOrders(profileId, workspaceId)
      this.setActiveTabIdFor(profileId, workspaceId, freshTab.state.id)
    } else {
      const currentActiveId = this.getActiveTabIdFor(profileId, workspaceId)
      const activeTab =
        (currentActiveId ? wsTabs.find((tab) => tab.state.id === currentActiveId) : undefined) ??
        wsTabs[0]
      this.setActiveTabIdFor(profileId, workspaceId, activeTab.state.id)
      this.materializeTabIfPending(activeTab)
    }

    this.syncActiveViewAttachment()
    this.deps.onStateChanged()
  }

  public handleProfileSwitched(profileId: string): void {
    const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const wsTabs = this.getWorkspaceTabsSorted(profileId, activeWorkspaceId)

    if (wsTabs.length === 0) {
      const profileTabs = this.getOrCreateProfileTabs(profileId)
      const freshTab = this.createInternalNewTab(profileId, activeWorkspaceId)
      profileTabs.push(freshTab)
      this.normalizeWorkspaceTabOrders(profileId, activeWorkspaceId)
      this.setActiveTabIdFor(profileId, activeWorkspaceId, freshTab.state.id)
    } else {
      const currentActiveId = this.getActiveTabIdFor(profileId, activeWorkspaceId)
      const activeTab =
        (currentActiveId ? wsTabs.find((tab) => tab.state.id === currentActiveId) : undefined) ??
        wsTabs[0]
      this.setActiveTabIdFor(profileId, activeWorkspaceId, activeTab.state.id)
      this.materializeTabIfPending(activeTab)
    }

    this.syncActiveViewAttachment()
    this.deps.onStateChanged()
  }

  public destroyWorkspaceTabsAndGroups(profileId: string, workspaceId: string): void {
    const profileTabs = this.tabsByProfile.get(profileId)
    if (profileTabs) {
      for (let i = profileTabs.length - 1; i >= 0; i--) {
        if (profileTabs[i].state.workspaceId === workspaceId) {
          this.destroyTabView(profileTabs[i])
          profileTabs.splice(i, 1)
        }
      }
    }

    const profileGroups = this.groupsByProfile.get(profileId)
    if (profileGroups) {
      for (let i = profileGroups.length - 1; i >= 0; i--) {
        if (profileGroups[i].workspaceId === workspaceId) {
          profileGroups.splice(i, 1)
        }
      }
    }

    const key = makeWorkspaceKey(profileId, workspaceId)
    this.activeTabIdByWorkspace.delete(key)
    this.closedTabsByWorkspace.delete(key)
    this.syncActiveViewAttachment()
  }

  public destroyProfileTabs(profileId: string): void {
    this.destroyProfileTabsInternal(profileId)
    this.restoredProfiles.delete(profileId)
  }

  public getTabCountForWorkspace(profileId: string, workspaceId: string): number {
    const profileTabs = this.tabsByProfile.get(profileId)
    if (!profileTabs) {
      return 0
    }
    return profileTabs.filter((tab) => tab.state.workspaceId === workspaceId).length
  }

  public getTabCountForProfile(profileId: string): number {
    return this.tabsByProfile.get(profileId)?.length ?? 0
  }

  public getTabs(): TabState[] {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    return this.getWorkspaceTabsSorted(profileId, workspaceId).map((item) =>
      this.cloneTabState(item.state)
    )
  }

  public getGroups(): TabGroupState[] {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    return this.getWorkspaceGroupsSorted(profileId, workspaceId).map((group) => ({ ...group }))
  }

  public getActiveTabId(): string | null {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    return this.getActiveTabIdFor(profileId, workspaceId)
  }

  public getActiveTabView(): WebContentsView | null {
    const activeTab = this.getActiveManagedTab()
    if (!activeTab || !this.isViewAlive(activeTab.view)) {
      return null
    }
    return activeTab.view
  }

  public exportProfileSession(profileId: string): PersistedProfileSession | null {
    if (!this.restoredProfiles.has(profileId) && !this.tabsByProfile.has(profileId)) {
      return null
    }

    const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const workspaces = this.deps.workspaceService.exportPersistedWorkspaces(profileId, (wsId) =>
      this.getActiveTabIdFor(profileId, wsId)
    )

    const validWorkspaceIds = new Set(workspaces.map((ws) => ws.id))
    const profileGroups = (this.groupsByProfile.get(profileId) ?? []).filter((group) =>
      validWorkspaceIds.has(group.workspaceId)
    )
    const groups: PersistedTabGroupRecord[] = profileGroups.map((group) => ({
      id: group.id,
      workspaceId: group.workspaceId,
      name: group.name,
      color: group.color,
      isCollapsed: group.isCollapsed,
      isHidden: group.isHidden,
      order: group.order,
      createdAt: group.createdAt
    }))

    const profileTabs = (this.tabsByProfile.get(profileId) ?? []).filter((tab) =>
      validWorkspaceIds.has(tab.state.workspaceId)
    )
    const tabs: PersistedTabRecord[] = profileTabs.map((tab) => ({
      id: tab.state.id,
      workspaceId: tab.state.workspaceId,
      groupId: tab.state.isPinned ? null : tab.state.groupId,
      title: tab.state.title,
      url: isSafeNavigationTarget(tab.state.url) ? tab.state.url : INTERNAL_NEWTAB_URL,
      favicon:
        tab.state.favicon !== null && isAllowedRemoteUrl(tab.state.favicon)
          ? tab.state.favicon
          : null,
      isPinned: tab.state.isPinned,
      order: tab.state.order,
      createdAt: tab.state.createdAt
    }))

    return {
      activeWorkspaceId,
      workspaces,
      groups,
      tabs
    }
  }

  public destroyAll(): void {
    for (const profileTabs of this.tabsByProfile.values()) {
      for (const tab of profileTabs) {
        this.destroyTabView(tab)
      }
    }
    this.tabsByProfile.clear()
    this.groupsByProfile.clear()
    this.activeTabIdByWorkspace.clear()
    this.closedTabsByWorkspace.clear()
    this.restoredProfiles.clear()
  }

  public getMemoryStats(autoSuspendMinutes: number): MemoryStats {
    const profileId = this.getActiveProfileId()
    const profileTabs = this.tabsByProfile.get(profileId) ?? []
    let liveViewsCount = 0
    let suspendedCount = 0

    for (const tab of profileTabs) {
      if (this.isViewAlive(tab.view)) {
        liveViewsCount += 1
      }
      if (tab.state.isSuspended) {
        suspendedCount += 1
      }
    }

    return {
      liveViewsCount,
      suspendedCount,
      totalTabsCount: profileTabs.length,
      autoSuspendMinutes
    }
  }

  public suspendTab(tabId: string): boolean {
    const profileId = this.getActiveProfileId()
    const profileTabs = this.tabsByProfile.get(profileId) ?? []
    const tab = profileTabs.find((item) => item.state.id === tabId)
    if (!tab) {
      return false
    }

    const candidate = this.toSuspensionCandidate(profileId, tab)
    if (!isTabEligibleForManualSuspend(candidate)) {
      return false
    }

    this.suspendManagedTabInternal(tab)
    this.deps.onStateChanged()
    return true
  }

  public suspendInactiveTabs(options?: { includeHiddenGroupsOnly?: boolean }): number {
    const profileId = this.getActiveProfileId()
    const profileTabs = this.tabsByProfile.get(profileId) ?? []
    let count = 0

    for (const tab of profileTabs) {
      const candidate = this.toSuspensionCandidate(profileId, tab)
      if (options?.includeHiddenGroupsOnly && !candidate.isInHiddenGroup) {
        continue
      }
      if (isTabEligibleForManualSuspend(candidate)) {
        this.suspendManagedTabInternal(tab)
        count += 1
      }
    }

    if (count > 0) {
      this.deps.onStateChanged()
    }
    return count
  }

  public runAutoSuspendSweep(profileId: string, thresholdMinutes: number): number {
    if (thresholdMinutes <= 0) {
      return 0
    }
    const profileTabs = this.tabsByProfile.get(profileId) ?? []
    const nowMs = Date.now()
    let count = 0

    for (const tab of profileTabs) {
      const candidate = this.toSuspensionCandidate(profileId, tab)
      if (isTabEligibleForAutoSuspend(candidate, nowMs, thresholdMinutes)) {
        this.suspendManagedTabInternal(tab)
        count += 1
      }
    }

    if (count > 0 && profileId === this.getActiveProfileId()) {
      this.deps.onStateChanged()
    }
    return count
  }

  private toSuspensionCandidate(profileId: string, tab: ManagedTab): TabSuspensionCandidate {
    const activeProfileId = this.getActiveProfileId()
    const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(activeProfileId)
    const activeTabId = this.getActiveTabIdFor(activeProfileId, activeWorkspaceId)
    const isActive =
      profileId === activeProfileId &&
      tab.state.workspaceId === activeWorkspaceId &&
      tab.state.id === activeTabId
    const hasLiveView = this.isViewAlive(tab.view)
    let isAudible = false
    if (hasLiveView && tab.view) {
      try {
        isAudible = tab.view.webContents.isCurrentlyAudible()
      } catch {
        isAudible = false
      }
    }
    const group =
      tab.state.groupId !== null
        ? this.findGroupInWorkspace(profileId, tab.state.workspaceId, tab.state.groupId)
        : undefined

    return {
      id: tab.state.id,
      isActive,
      isPinned: tab.state.isPinned,
      isInternal: tab.state.isInternal,
      isSuspended: tab.state.isSuspended,
      hasLiveView,
      isAudible,
      isInHiddenGroup: Boolean(group?.isHidden),
      lastActiveAt: tab.state.lastActiveAt
    }
  }

  private suspendManagedTabInternal(tab: ManagedTab): void {
    this.destroyTabView(tab)
    tab.isPendingRestore = true
    tab.state.isSuspended = true
    tab.state.isLoading = false
  }

  private materializeTabIfPending(tab: ManagedTab): void {
    if (!tab.isPendingRestore) {
      return
    }
    tab.isPendingRestore = false
    tab.state.isSuspended = false
    tab.state.lastActiveAt = Date.now()

    if (tab.state.isInternal || !isAllowedRemoteUrl(tab.state.url)) {
      return
    }

    if (!this.isViewAlive(tab.view)) {
      tab.view = this.createWebContentsView(tab)
    }

    tab.state.isLoading = true
    tab.state.loadError = null
    void this.loadRemoteUrl(tab, tab.state.url)
  }

  private createWebContentsView(tab: ManagedTab): WebContentsView {
    const ownerProfile =
      this.deps.profileService.getProfileById(tab.state.profileId) ??
      this.deps.profileService.getActiveProfile()

    // Garantiza que la partición de sesión del perfil propietario esté endurecida
    this.deps.profileService.getSessionForProfile(ownerProfile.id)

    const view = new WebContentsView({
      webPreferences: {
        partition: ownerProfile.partition,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false
      }
    })

    const { webContents } = view

    attachNavigationGuards(webContents, {
      partition: ownerProfile.partition,
      onOpenInNewTab: (url) => {
        const activeProfileId = this.getActiveProfileId()
        const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(activeProfileId)
        if (
          tab.state.profileId === activeProfileId &&
          tab.state.workspaceId === activeWorkspaceId
        ) {
          if (this.isAllowedExtensionUrlFn?.(activeProfileId, url)) {
            this.createTabForExtension(activeProfileId, { url, active: true })
          } else {
            this.createTab({ url, activate: true })
          }
        }
      },
      isAllowedExtensionUrl: (url) =>
        this.isAllowedExtensionUrlFn?.(tab.state.profileId, url) ?? false
    })

    attachBrowserShortcuts(webContents, this.deps.shortcutCallbacks)

    const mainWindow = this.deps.windowManager.getWindow()
    if (mainWindow && !mainWindow.isDestroyed()) {
      this.chromeExtensionsRuntime?.addTab(ownerProfile.id, webContents, mainWindow)
    }

    webContents.on('context-menu', (_event, params) => {
      if (webContents.isDestroyed()) {
        return
      }
      const menu = new Menu()
      const templateItems: Electron.MenuItemConstructorOptions[] = []

      if (params.linkURL && isAllowedRemoteUrl(params.linkURL)) {
        templateItems.push(
          {
            label: 'Abrir enlace en nueva pestaña',
            click: () => {
              this.createTab({ url: params.linkURL, activate: true })
            }
          },
          { type: 'separator' }
        )
      }

      if (params.isEditable) {
        templateItems.push(
          { label: 'Deshacer', role: 'undo' },
          { label: 'Rehacer', role: 'redo' },
          { type: 'separator' },
          { label: 'Cortar', role: 'cut' },
          { label: 'Copiar', role: 'copy' },
          { label: 'Pegar', role: 'paste' },
          { label: 'Seleccionar todo', role: 'selectAll' }
        )
      } else {
        if (params.selectionText.trim().length > 0) {
          templateItems.push({ label: 'Copiar', role: 'copy' }, { type: 'separator' })
        }
        templateItems.push(
          {
            label: 'Atrás',
            enabled: webContents.navigationHistory.canGoBack(),
            click: () => webContents.navigationHistory.goBack()
          },
          {
            label: 'Adelante',
            enabled: webContents.navigationHistory.canGoForward(),
            click: () => webContents.navigationHistory.goForward()
          },
          {
            label: 'Recargar',
            click: () => webContents.reload()
          },
          { type: 'separator' },
          {
            label: 'Guardar página en Herramientas...',
            enabled: isAllowedRemoteUrl(webContents.getURL()),
            click: () => {
              this.deps.onRequestSaveTool?.()
            }
          }
        )
      }

      templateItems.push(
        { type: 'separator' },
        {
          label: 'Inspeccionar',
          click: () => {
            if (webContents.isDestroyed()) return
            if (!webContents.isDevToolsOpened()) {
              webContents.openDevTools({ mode: 'detach', activate: true })
            }
            webContents.inspectElement(params.x, params.y)
          }
        },
        {
          label: 'Ver consola (DevTools)',
          click: () => {
            if (webContents.isDestroyed()) return
            if (!webContents.isDevToolsOpened()) {
              webContents.openDevTools({ mode: 'detach', activate: true })
            } else {
              webContents.devToolsWebContents?.focus()
            }
          }
        }
      )

      const builtMenu = Menu.buildFromTemplate(templateItems)
      for (const item of builtMenu.items) {
        menu.append(item)
      }

      const extensionItems =
        this.chromeExtensionsRuntime?.getContextMenuItems(ownerProfile.id, webContents, params) ??
        []
      if (extensionItems.length > 0) {
        menu.append(new MenuItem({ type: 'separator' }))
        for (const extItem of extensionItems) {
          menu.append(extItem)
        }
      }

      menu.popup()
    })

    const isCurrentView = (): boolean => tab.view === view && !webContents.isDestroyed()

    webContents.once('destroyed', () => {
      if (tab.view === view) {
        tab.view = null
        tab.isAttached = false
      }
    })

    const emitHistoryIfAllowed = (): void => {
      if (!tab.state.isInternal && isAllowedRemoteUrl(tab.state.url)) {
        this.deps.onHistoryVisit?.(tab.state.profileId, {
          url: tab.state.url,
          title: tab.state.title,
          favicon: tab.state.favicon
        })
      }
    }

    webContents.on('did-start-loading', () => {
      if (!isCurrentView()) {
        return
      }
      tab.state.isLoading = true
      this.syncHistoryFlags(tab)
      this.deps.onStateChanged()
    })

    webContents.on('did-stop-loading', () => {
      if (!isCurrentView()) {
        return
      }
      tab.state.isLoading = false
      this.syncHistoryFlags(tab)
      this.scheduleThumbnailCapture(tab, 350)
      this.deps.onStateChanged()
    })

    webContents.on('did-finish-load', () => {
      if (!isCurrentView()) {
        return
      }
      tab.state.isLoading = false
      const currentUrl = webContents.getURL()
      if (currentUrl && isAllowedRemoteUrl(currentUrl)) {
        tab.state.url = currentUrl
      }
      const title = webContents.getTitle()
      if (title && title.trim().length > 0) {
        tab.state.title = title.trim()
      }
      this.syncHistoryFlags(tab)
      emitHistoryIfAllowed()
      this.scheduleThumbnailCapture(tab, 450)
      this.deps.onStateChanged()
    })

    webContents.on('did-navigate', (_event, url) => {
      if (!isCurrentView() || !isAllowedRemoteUrl(url)) {
        return
      }
      tab.state.url = url
      tab.state.isInternal = false
      tab.state.loadError = null
      tab.state.favicon = null
      this.syncHistoryFlags(tab)
      this.syncActiveViewAttachment()
      this.deps.onStateChanged()
    })

    webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (!isCurrentView() || !isMainFrame || !isAllowedRemoteUrl(url)) {
        return
      }
      tab.state.url = url
      this.syncHistoryFlags(tab)
      emitHistoryIfAllowed()
      this.scheduleThumbnailCapture(tab, 650)
      this.deps.onStateChanged()
    })

    webContents.on('page-title-updated', (_event, title) => {
      if (!isCurrentView()) {
        return
      }
      const cleaned = title.trim()
      if (cleaned.length > 0) {
        tab.state.title = cleaned
        emitHistoryIfAllowed()
        this.deps.onStateChanged()
      }
    })

    webContents.on('page-favicon-updated', (_event, favicons) => {
      if (!isCurrentView()) {
        return
      }
      const safeFavicon = favicons.find((candidate) => isAllowedRemoteUrl(candidate)) ?? null
      tab.state.favicon = safeFavicon
      this.deps.onStateChanged()
    })

    webContents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isCurrentView() || !isMainFrame || errorCode === ERR_ABORTED) {
          return
        }
        tab.state.isLoading = false
        tab.state.loadError = {
          errorCode,
          errorDescription: errorDescription || 'No se pudo cargar la página solicitada.',
          validatedURL: validatedURL || tab.state.url
        }
        this.syncHistoryFlags(tab)
        this.syncActiveViewAttachment()
        this.deps.onStateChanged()
      }
    )

    return view
  }

  private async loadRemoteUrl(tab: ManagedTab, url: string): Promise<void> {
    if (!this.isViewAlive(tab.view)) {
      return
    }
    try {
      await tab.view.webContents.loadURL(url)
    } catch {
      // Los errores reales de carga se gestionan mediante el evento 'did-fail-load'
    }
  }

  private syncHistoryFlags(tab: ManagedTab): void {
    if (this.isViewAlive(tab.view)) {
      tab.state.canGoBack = tab.view.webContents.navigationHistory.canGoBack()
      tab.state.canGoForward = tab.view.webContents.navigationHistory.canGoForward()
      return
    }
    tab.state.canGoBack = false
    tab.state.canGoForward = false
  }

  private syncActiveViewAttachment(): void {
    const mainWindow = this.deps.windowManager.getWindow()
    if (!mainWindow || mainWindow.isDestroyed()) {
      return
    }

    for (const profileTabs of this.tabsByProfile.values()) {
      for (const tab of profileTabs) {
        const shouldBeAttached = this.shouldAttachTab(tab)
        if (!shouldBeAttached && tab.isAttached && tab.view) {
          try {
            mainWindow.contentView.removeChildView(tab.view)
          } catch {
            // La vista ya pudo haber sido removida previamente
          }
          tab.isAttached = false
        }
      }
    }

    const activeTab = this.getActiveManagedTab()
    if (activeTab && this.shouldAttachTab(activeTab) && activeTab.view) {
      if (!activeTab.isAttached) {
        mainWindow.contentView.addChildView(activeTab.view)
        activeTab.isAttached = true
      }
      this.chromeExtensionsRuntime?.selectTab(activeTab.state.profileId, activeTab.view.webContents)
      this.reapplyActiveBounds()
      if (!activeTab.state.isLoading) {
        this.scheduleThumbnailCapture(activeTab, 220)
      }
    }
  }

  private shouldAttachTab(tab: ManagedTab): boolean {
    if (this.isOverlayVisible || this.isTabSwitcherOverlayVisible) {
      return false
    }
    const activeProfileId = this.getActiveProfileId()
    const activeWorkspaceId = this.deps.workspaceService.getActiveWorkspaceId(activeProfileId)
    const activeTabId = this.getActiveTabIdFor(activeProfileId, activeWorkspaceId)
    return (
      tab.state.profileId === activeProfileId &&
      tab.state.workspaceId === activeWorkspaceId &&
      tab.state.id === activeTabId &&
      !tab.state.isInternal &&
      tab.state.loadError === null &&
      this.isViewAlive(tab.view)
    )
  }

  private isViewAlive(view: WebContentsView | null | undefined): view is WebContentsView {
    try {
      return Boolean(view && view.webContents && !view.webContents.isDestroyed())
    } catch {
      return false
    }
  }

  private destroyTabView(tab: ManagedTab): void {
    if (!tab.view) {
      return
    }

    const view = tab.view
    tab.view = null

    if (tab.isAttached) {
      const mainWindow = this.deps.windowManager.getWindow()
      if (mainWindow && !mainWindow.isDestroyed()) {
        try {
          mainWindow.contentView.removeChildView(view)
        } catch {
          // Ignorar si ya fue desadjuntado
        }
      }
      tab.isAttached = false
    }

    if (this.isViewAlive(view)) {
      this.chromeExtensionsRuntime?.removeTab(tab.state.profileId, view.webContents)
      view.webContents.close()
    }
  }

  private destroyProfileTabsInternal(profileId: string): void {
    const profileTabs = this.tabsByProfile.get(profileId)
    if (profileTabs) {
      for (const tab of profileTabs) {
        this.clearTabThumbnail(tab.state.id)
        this.destroyTabView(tab)
      }
      profileTabs.length = 0
    }
    this.tabsByProfile.delete(profileId)
    this.groupsByProfile.delete(profileId)

    const prefix = `${profileId}:`
    for (const key of Array.from(this.activeTabIdByWorkspace.keys())) {
      if (key.startsWith(prefix)) {
        this.activeTabIdByWorkspace.delete(key)
      }
    }
    for (const key of Array.from(this.mruTabIdsByWorkspace.keys())) {
      if (key.startsWith(prefix)) {
        this.mruTabIdsByWorkspace.delete(key)
      }
    }
    for (const key of Array.from(this.closedTabsByWorkspace.keys())) {
      if (key.startsWith(prefix)) {
        this.closedTabsByWorkspace.delete(key)
      }
    }
  }

  private createInternalNewTab(profileId: string, workspaceId: string): ManagedTab {
    return {
      state: {
        id: randomUUID(),
        profileId,
        workspaceId,
        groupId: null,
        title: DEFAULT_NEWTAB_TITLE,
        url: INTERNAL_NEWTAB_URL,
        favicon: null,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        isInternal: true,
        isPinned: false,
        isSuspended: false,
        lastActiveAt: Date.now(),
        order: 0,
        loadError: null,
        createdAt: Date.now()
      },
      view: null,
      isAttached: false,
      isPendingRestore: false
    }
  }

  private normalizeGroupOrders(profileId: string, workspaceId: string): void {
    const groups = this.getWorkspaceGroupsSorted(profileId, workspaceId)
    groups.forEach((group, index) => {
      group.order = index
    })
  }

  private normalizeWorkspaceTabOrders(profileId: string, workspaceId: string): void {
    const wsTabs = this.getWorkspaceTabsSorted(profileId, workspaceId)
    const groups = this.getWorkspaceGroupsSorted(profileId, workspaceId)
    const validGroupIds = new Set(groups.map((g) => g.id))

    const pinnedTabs: ManagedTab[] = []
    const groupedBuckets = new Map<string, ManagedTab[]>()
    for (const group of groups) {
      groupedBuckets.set(group.id, [])
    }
    const ungroupedTabs: ManagedTab[] = []

    for (const tab of wsTabs) {
      if (tab.state.isPinned) {
        tab.state.groupId = null
        pinnedTabs.push(tab)
      } else if (tab.state.groupId !== null && validGroupIds.has(tab.state.groupId)) {
        groupedBuckets.get(tab.state.groupId)!.push(tab)
      } else {
        tab.state.groupId = null
        ungroupedTabs.push(tab)
      }
    }

    let cursor = 0
    for (const tab of pinnedTabs) {
      tab.state.order = cursor++
    }
    for (const group of groups) {
      for (const tab of groupedBuckets.get(group.id) ?? []) {
        tab.state.order = cursor++
      }
    }
    for (const tab of ungroupedTabs) {
      tab.state.order = cursor++
    }
  }

  private computeFallbackBounds(contentW: number, contentH: number): ViewportBounds {
    const x = this.deps.configService.getIsSidebarOpen()
      ? this.deps.configService.getSidebarWidth()
      : 0
    return {
      x,
      y: TOPBAR_HEIGHT,
      width: Math.max(0, contentW - x),
      height: Math.max(0, contentH - TOPBAR_HEIGHT)
    }
  }

  private getActiveProfileId(): string {
    return this.deps.profileService.getActiveProfile().id
  }

  private getOrCreateProfileTabs(profileId: string): ManagedTab[] {
    let tabs = this.tabsByProfile.get(profileId)
    if (!tabs) {
      tabs = []
      this.tabsByProfile.set(profileId, tabs)
    }
    return tabs
  }

  private getOrCreateProfileGroups(profileId: string): TabGroupState[] {
    let groups = this.groupsByProfile.get(profileId)
    if (!groups) {
      groups = []
      this.groupsByProfile.set(profileId, groups)
    }
    return groups
  }

  private getWorkspaceTabsSorted(profileId: string, workspaceId: string): ManagedTab[] {
    const profileTabs = this.tabsByProfile.get(profileId) ?? []
    return profileTabs
      .filter((item) => item.state.workspaceId === workspaceId)
      .sort(compareManagedTabs)
  }

  private getWorkspaceGroupsSorted(profileId: string, workspaceId: string): TabGroupState[] {
    const profileGroups = this.groupsByProfile.get(profileId) ?? []
    return profileGroups
      .filter((group) => group.workspaceId === workspaceId)
      .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.createdAt - b.createdAt))
  }

  private findTabInWorkspace(
    profileId: string,
    workspaceId: string,
    tabId: string
  ): ManagedTab | undefined {
    const profileTabs = this.tabsByProfile.get(profileId)
    return profileTabs?.find(
      (item) => item.state.workspaceId === workspaceId && item.state.id === tabId
    )
  }

  private findTabInActiveWorkspace(tabId: string): ManagedTab | undefined {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    return this.findTabInWorkspace(profileId, workspaceId, tabId)
  }

  private findGroupInWorkspace(
    profileId: string,
    workspaceId: string,
    groupId: string
  ): TabGroupState | undefined {
    const profileGroups = this.groupsByProfile.get(profileId)
    return profileGroups?.find(
      (group) => group.workspaceId === workspaceId && group.id === groupId
    )
  }

  private getActiveTabIdFor(profileId: string, workspaceId: string): string | null {
    return this.activeTabIdByWorkspace.get(makeWorkspaceKey(profileId, workspaceId)) ?? null
  }

  private setActiveTabIdFor(
    profileId: string,
    workspaceId: string,
    tabId: string | null
  ): void {
    const wsKey = makeWorkspaceKey(profileId, workspaceId)
    this.activeTabIdByWorkspace.set(wsKey, tabId)
    if (tabId !== null) {
      const current = this.mruTabIdsByWorkspace.get(wsKey) ?? []
      const next = [tabId, ...current.filter((id) => id !== tabId)]
      this.mruTabIdsByWorkspace.set(wsKey, next)
      const activeTab = this.findTabInWorkspace(profileId, workspaceId, tabId)
      if (activeTab) {
        activeTab.state.lastActiveAt = Date.now()
      }
    }
  }

  private removeTabFromMru(profileId: string, workspaceId: string, tabId: string): void {
    const wsKey = makeWorkspaceKey(profileId, workspaceId)
    const current = this.mruTabIdsByWorkspace.get(wsKey)
    if (!current) return
    this.mruTabIdsByWorkspace.set(
      wsKey,
      current.filter((id) => id !== tabId)
    )
  }

  private scheduleThumbnailCapture(tab: ManagedTab, delayMs: number): void {
    if (process.env.NEXO_SMOKE_TEST === '1' || tab.state.isInternal) {
      return
    }
    const tabId = tab.state.id
    const existing = this.thumbnailTimers.get(tabId)
    if (existing) {
      clearTimeout(existing)
    }
    const timer = setTimeout(() => {
      this.thumbnailTimers.delete(tabId)
      if (!this.isOverlayVisible && !this.isTabSwitcherOverlayVisible) {
        void this.captureTabThumbnail(tabId)
      }
    }, delayMs)
    this.thumbnailTimers.set(tabId, timer)
  }

  private clearTabThumbnail(tabId: string): void {
    const existing = this.thumbnailTimers.get(tabId)
    if (existing) {
      clearTimeout(existing)
      this.thumbnailTimers.delete(tabId)
    }
    this.tabThumbnails.delete(tabId)
  }

  private getActiveManagedTab(): ManagedTab | null {
    const profileId = this.getActiveProfileId()
    const workspaceId = this.deps.workspaceService.getActiveWorkspaceId(profileId)
    const activeTabId = this.getActiveTabIdFor(profileId, workspaceId)
    if (!activeTabId) {
      return null
    }
    return this.findTabInWorkspace(profileId, workspaceId, activeTabId) ?? null
  }

  private generateUniqueGroupId(existing: TabGroupState[]): string {
    let candidate = `grp-${randomUUID().slice(0, 8)}`
    while (existing.some((group) => group.id === candidate)) {
      candidate = `grp-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }

  private cloneTabState(state: TabState): TabState {
    return {
      ...state,
      loadError: state.loadError ? { ...state.loadError } : null
    }
  }
}
