import { create } from 'zustand'
import { DEFAULT_WORKSPACE_ID } from '@shared/constants'
import {
  doesTabUrlMatchFavorite,
  extractFavoriteDisplayHost,
  filterFavoritesForWorkspace,
  MAX_FAVORITE_SHORTCUTS,
  normalizeFavoriteUrl,
  reorderFavoriteList,
  resolveFavoriteFavicon
} from '@shared/favorites'
import { isAllowedRemoteUrl } from '@shared/url'
import type {
  ChromeGroupColor,
  ExtensionMemorySummary,
  ExtensionPanelSection,
  FavoriteShortcut,
  HiddenCollectionRecord,
  LiveChromeGroup,
  LiveChromeTab,
  PersistedNexoExtensionState,
  ThemeMode
} from '../types/extension'
import {
  activateChromeTab,
  addTabToChromeGroup,
  closeChromeTabs,
  createChromeGroup,
  createChromeTab,
  createChromeTabInGroup,
  discardChromeTab,
  duplicateChromeTab,
  moveChromeTab,
  navigateAndPinChromeTab,
  openChromeAppearanceSettings,
  openChromeShortcutsSettings,
  openChromeSiteDataSettings,
  openChromeStartupSettings,
  openSavedTabsWithGroups,
  queryCurrentWindowState,
  restoreSessionBackupTabs,
  togglePinChromeTab,
  ungroupChromeTabs,
  updateChromeGroup
} from '../services/chromeTabsBridge'
import {
  buildActiveSessionBackup,
  exportFullExtensionBackupToJson,
  importFullExtensionBackupFromJson
} from '../services/fullBackup'
import {
  getPreviousMruTabId,
  recordMruActivation
} from '../services/mruHistory'
import {
  loadPersistedExtensionState,
  savePersistedExtensionState
} from '../services/storage'
import {
  addCategoryToLibrary,
  addToolToLibrary,
  deleteCategoryFromLibrary,
  exportToolsLibraryToJson,
  importToolsLibraryFromJson,
  removeToolFromLibrary,
  reorderToolCategoryInLibrary,
  reorderToolInLibrary,
  updateToolInLibrary
} from '../services/toolsLibrary'
import {
  buildHiddenCollectionFromGroup,
  buildPinnedSnapshotsFromTabs,
  buildSnapshotsFromTabs,
  computeChromeMoveIndex,
  computeMemorySummary,
  createDefaultPersistedState,
  createWorkspaceRecord,
  deleteWorkspaceRecord,
  isTabEligibleForDiscard,
  updateWorkspaceRecord
} from '../services/workspacesAndCollections'

interface NexoExtensionStore {
  isReady: boolean
  persisted: PersistedNexoExtensionState
  windowId: number | null
  tabs: LiveChromeTab[]
  groups: LiveChromeGroup[]
  mruTabIds: number[]
  thumbnailsByTabId: Record<number, string>
  favoriteTabIdByFavId: Record<string, number>
  mruStepTick: number
  memorySummary: ExtensionMemorySummary
  activeSection: ExtensionPanelSection
  isCommandPaletteOpen: boolean
  isMruSwitcherOpen: boolean
  isBackupModalOpen: boolean
  isCreateCollectionOpen: boolean
  isSessionBannerDismissed: boolean
  draggingTabId: number | null
  feedbackMessage: { kind: 'info' | 'error'; text: string } | null

  initialize: () => () => void
  setDraggingTabId: (tabId: number | null) => void
  refreshLiveTabs: () => Promise<void>
  setActiveSection: (section: ExtensionPanelSection) => void
  setCommandPaletteOpen: (open: boolean) => void
  setMruSwitcherOpen: (open: boolean) => void
  setBackupModalOpen: (open: boolean) => void
  setCreateCollectionOpen: (open: boolean) => void
  dismissSessionBanner: () => void
  quickSwitchPreviousTab: () => Promise<void>
  openShortcutsSettings: () => Promise<void>
  openStartupSettings: () => Promise<void>
  openSiteDataSettings: () => Promise<void>
  setAutoRestoreSessionOnStartup: (enabled: boolean) => Promise<void>
  setKeepSessionsAcrossRestart: (enabled: boolean) => Promise<void>
  protectActiveSessionCookiesNow: () => Promise<{ updated: number; failed: number; remaining: number }>
  saveCurrentSessionBackupNow: () => Promise<boolean>
  restoreLastSessionBackup: () => Promise<boolean>
  exportFullBackupJson: () => string
  importFullBackupJson: (rawJson: string) => Promise<boolean>
  clearFeedback: () => void
  toggleTheme: () => Promise<void>
  setAutoSuspendMinutes: (minutes: number) => Promise<void>

  // Pestañas y memoria
  activateTab: (tabId: number) => Promise<void>
  closeTab: (tabId: number) => Promise<void>
  togglePinTab: (tabId: number, currentPinned: boolean) => Promise<void>
  newTab: (url?: string) => Promise<void>
  duplicateTab: (tabId: number) => Promise<void>
  moveTabToGroup: (tabId: number, targetGroupId: number | null, targetPinned?: boolean) => Promise<void>
  reorderTabRelative: (
    draggedTabId: number,
    targetTabId: number,
    position: 'before' | 'after'
  ) => Promise<void>
  discardTab: (tabId: number) => Promise<void>
  discardAllInactiveTabs: () => Promise<number>
  openLeftPanelSettings: () => Promise<void>

  // Colecciones (grupos nativos + ocultables)
  createCollectionFromActiveOrNew: (name: string, color: ChromeGroupColor) => Promise<void>
  createCollectionFromTab: (tabId: number, name: string, color: ChromeGroupColor) => Promise<void>
  newTabInCollection: (groupId: number) => Promise<void>
  closeCollectionTabs: (groupId: number) => Promise<void>
  renameOrRecolorCollection: (
    groupId: number,
    patch: { title?: string; color?: ChromeGroupColor; collapsed?: boolean }
  ) => Promise<void>
  addTabToCollection: (tabId: number, groupId: number) => Promise<void>
  removeTabFromCollection: (tabId: number) => Promise<void>
  ungroupCollection: (groupId: number) => Promise<void>
  hideCollection: (groupId: number) => Promise<void>
  focusOnlyCollection: (groupId: number) => Promise<void>
  restoreHiddenCollection: (collectionId: string) => Promise<void>
  restoreAllHiddenCollections: () => Promise<void>
  deleteHiddenCollection: (collectionId: string) => Promise<void>

  // Espacios de trabajo
  createWorkspace: (name: string, color?: string) => Promise<boolean>
  updateWorkspace: (workspaceId: string, patch: { name?: string; color?: string }) => Promise<boolean>
  switchWorkspace: (targetWorkspaceId: string) => Promise<void>
  deleteWorkspace: (workspaceId: string) => Promise<boolean>

  // Favoritos 3×3 (estilo Arc)
  addFavorite: (input: { title: string; url: string; favicon?: string | null }) => Promise<boolean>
  updateFavorite: (input: {
    favoriteId: string
    title?: string
    url?: string
  }) => Promise<boolean>
  removeFavorite: (favoriteId: string) => Promise<void>
  reorderFavorite: (
    draggedFavoriteId: string,
    targetFavoriteId: string,
    position: 'before' | 'after'
  ) => Promise<void>
  pinTabToFavorites: (
    tabId: number,
    insertRelativeTo?: { targetFavId: string; position: 'before' | 'after' }
  ) => Promise<boolean>
  openFavorite: (favoriteId: string, forceNewTab?: boolean) => Promise<void>

  // Biblioteca de Herramientas
  addToolCategory: (name: string, color?: string) => Promise<boolean>
  deleteToolCategory: (categoryId: string) => Promise<boolean>
  reorderToolCategory: (
    draggedCategoryId: string,
    targetCategoryId: string,
    position: 'before' | 'after'
  ) => Promise<void>
  addTool: (input: {
    name: string
    url: string
    description?: string
    categoryId: string
    favicon?: string | null
  }) => Promise<boolean>
  updateTool: (input: {
    toolId: string
    name?: string
    url?: string
    description?: string
    categoryId?: string
  }) => Promise<boolean>
  removeTool: (toolId: string) => Promise<void>
  reorderTool: (
    draggedToolId: string,
    targetToolId: string,
    position: 'before' | 'after'
  ) => Promise<void>
  exportToolsJson: () => string
  importToolsJson: (rawJson: string) => Promise<boolean>
}

const FAV_TAB_LINKS_SESSION_KEY = 'nexo_fav_tab_links_v1'

function isReusableEmptyNewTabUrl(rawUrl: string): boolean {
  const lower = rawUrl.trim().toLowerCase()
  return (
    lower === '' ||
    lower === 'about:blank' ||
    lower.startsWith('chrome://newtab') ||
    lower.startsWith('edge://newtab') ||
    lower.startsWith('brave://newtab')
  )
}

async function loadFavoriteTabLinks(): Promise<Record<string, number>> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return {}
  try {
    const raw = await chrome.storage.session.get<Record<string, unknown>>(FAV_TAB_LINKS_SESSION_KEY)
    const map = raw[FAV_TAB_LINKS_SESSION_KEY]
    if (!map || typeof map !== 'object') return {}
    const parsed: Record<string, number> = {}
    for (const [favId, tabId] of Object.entries(map as Record<string, unknown>)) {
      if (typeof tabId === 'number' && Number.isInteger(tabId)) {
        parsed[favId] = tabId
      }
    }
    return parsed
  } catch {
    return {}
  }
}

async function saveFavoriteTabLinks(links: Record<string, number>): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return
  try {
    await chrome.storage.session.set({ [FAV_TAB_LINKS_SESSION_KEY]: links })
  } catch {
    // Ignorar errores transitorios de storage.session
  }
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

export const useNexoExtensionStore = create<NexoExtensionStore>((set, get) => {
  const commitPersisted = async (next: PersistedNexoExtensionState): Promise<void> => {
    set({ persisted: next })
    applyThemeToDocument(next.settings.theme)
    await savePersistedExtensionState(next)
  }

  const showFeedback = (kind: 'info' | 'error', text: string): void => {
    set({ feedbackMessage: { kind, text } })
  }

  const setFavoriteTabLinks = async (nextLinks: Record<string, number>): Promise<void> => {
    set({ favoriteTabIdByFavId: nextLinks })
    await saveFavoriteTabLinks(nextLinks)
  }

  return {
    isReady: false,
    persisted: createDefaultPersistedState(0),
    windowId: null,
    tabs: [],
    groups: [],
    mruTabIds: [],
    thumbnailsByTabId: {},
    favoriteTabIdByFavId: {},
    mruStepTick: 0,
    memorySummary: {
      totalTabs: 0,
      activeInRam: 0,
      suspendedCount: 0,
      eligibleToSuspendCount: 0
    },
    activeSection: 'tabs',
    isCommandPaletteOpen: false,
    isMruSwitcherOpen: false,
    isBackupModalOpen: false,
    isCreateCollectionOpen: false,
    isSessionBannerDismissed: false,
    draggingTabId: null,
    feedbackMessage: null,

    setDraggingTabId: (tabId) => set({ draggingTabId: tabId }),
    setCreateCollectionOpen: (open) => set({ isCreateCollectionOpen: open }),

    initialize: () => {
      let disposed = false
      let refreshTimer: ReturnType<typeof setTimeout> | null = null

      const scheduleRefresh = (): void => {
        if (disposed) return
        if (refreshTimer !== null) {
          clearTimeout(refreshTimer)
        }
        refreshTimer = setTimeout(() => {
          refreshTimer = null
          if (!disposed) {
            void get().refreshLiveTabs()
          }
        }, 60)
      }

      void (async () => {
        const [persisted, savedLinks] = await Promise.all([
          loadPersistedExtensionState(),
          loadFavoriteTabLinks()
        ])
        if (disposed) return
        applyThemeToDocument(persisted.settings.theme)
        set({ persisted, favoriteTabIdByFavId: savedLinks })
        await get().refreshLiveTabs()
        if (!disposed) {
          set({ isReady: true })
        }
      })()

      const onMessage = (message: unknown): void => {
        if (!message || typeof message !== 'object' || !('type' in message)) return
        const msgType = (message as { type: unknown }).type
        if (msgType === 'NEXO_OPEN_COMMAND_PALETTE') {
          set({ isMruSwitcherOpen: false, isCommandPaletteOpen: true })
        } else if (msgType === 'NEXO_OPEN_MRU_SWITCHER') {
          set((state) => ({
            isCommandPaletteOpen: false,
            isBackupModalOpen: false,
            isMruSwitcherOpen: true,
            mruStepTick: state.isMruSwitcherOpen ? state.mruStepTick + 1 : 0
          }))
          void get().refreshLiveTabs()
        }
      }

      const onStorageChanged = (
        changes: Record<string, { newValue?: unknown }>,
        areaName: string
      ): void => {
        if (areaName === 'session' && 'nexo_tab_thumbnails_v1' in changes) {
          const rawMap = changes['nexo_tab_thumbnails_v1']?.newValue as
            | Record<string, string>
            | undefined
          if (rawMap && typeof rawMap === 'object') {
            const parsed: Record<number, string> = {}
            for (const [k, v] of Object.entries(rawMap)) {
              const id = Number.parseInt(k, 10)
              if (!Number.isNaN(id) && typeof v === 'string') {
                parsed[id] = v
              }
            }
            set({ thumbnailsByTabId: parsed })
          }
          return
        }
        if (areaName !== 'local') return
        if ('nexo_session_backup_v1' in changes && !('nexo_extension_state_v1' in changes) && !('nexo_favorites_v1' in changes)) {
          const nextBackup = changes['nexo_session_backup_v1']?.newValue as
            | PersistedNexoExtensionState['lastSessionBackup']
            | undefined
          if (!disposed && nextBackup !== undefined) {
            set((state) => ({
              persisted: {
                ...state.persisted,
                lastSessionBackup: nextBackup
              }
            }))
          }
          return
        }
        if ('nexo_extension_state_v1' in changes || 'nexo_favorites_v1' in changes) {
          void loadPersistedExtensionState().then((updated) => {
            if (!disposed) {
              applyThemeToDocument(updated.settings.theme)
              set({ persisted: updated })
            }
          })
        }
        if ('nexo_mru_by_window_v1' in changes) {
          const winId = get().windowId
          const map = changes['nexo_mru_by_window_v1']?.newValue as
            | Record<string, number[]>
            | undefined
          if (winId !== null && map && Array.isArray(map[String(winId)])) {
            set({ mruTabIds: map[String(winId)] })
          }
        }
      }

      if (typeof chrome !== 'undefined' && chrome.tabs) {
        chrome.tabs.onCreated.addListener(scheduleRefresh)
        chrome.tabs.onRemoved.addListener(scheduleRefresh)
        chrome.tabs.onUpdated.addListener(scheduleRefresh)
        chrome.tabs.onActivated.addListener(scheduleRefresh)
        chrome.tabs.onMoved.addListener(scheduleRefresh)
        chrome.tabs.onAttached.addListener(scheduleRefresh)
        chrome.tabs.onDetached.addListener(scheduleRefresh)
      }
      if (typeof chrome !== 'undefined' && chrome.tabGroups) {
        chrome.tabGroups.onCreated.addListener(scheduleRefresh)
        chrome.tabGroups.onRemoved.addListener(scheduleRefresh)
        chrome.tabGroups.onUpdated.addListener(scheduleRefresh)
        chrome.tabGroups.onMoved.addListener(scheduleRefresh)
      }
      if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
        chrome.runtime.onMessage.addListener(onMessage)
      }
      if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.addListener(onStorageChanged)
      }

      return () => {
        disposed = true
        if (refreshTimer !== null) clearTimeout(refreshTimer)
        if (typeof chrome !== 'undefined' && chrome.tabs) {
          chrome.tabs.onCreated.removeListener(scheduleRefresh)
          chrome.tabs.onRemoved.removeListener(scheduleRefresh)
          chrome.tabs.onUpdated.removeListener(scheduleRefresh)
          chrome.tabs.onActivated.removeListener(scheduleRefresh)
          chrome.tabs.onMoved.removeListener(scheduleRefresh)
          chrome.tabs.onAttached.removeListener(scheduleRefresh)
          chrome.tabs.onDetached.removeListener(scheduleRefresh)
        }
        if (typeof chrome !== 'undefined' && chrome.tabGroups) {
          chrome.tabGroups.onCreated.removeListener(scheduleRefresh)
          chrome.tabGroups.onRemoved.removeListener(scheduleRefresh)
          chrome.tabGroups.onUpdated.removeListener(scheduleRefresh)
          chrome.tabGroups.onMoved.removeListener(scheduleRefresh)
        }
        if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
          chrome.runtime.onMessage.removeListener(onMessage)
        }
        if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
          chrome.storage.onChanged.removeListener(onStorageChanged)
        }
      }
    },

    refreshLiveTabs: async () => {
      const { windowId, tabs, groups } = await queryCurrentWindowState()
      let mruTabIds = get().mruTabIds
      if (typeof chrome !== 'undefined' && chrome.storage?.local && windowId !== null) {
        try {
          const raw = await chrome.storage.local.get<Record<string, unknown>>('nexo_mru_by_window_v1')
          const map = raw['nexo_mru_by_window_v1'] as Record<string, number[]> | undefined
          if (map && Array.isArray(map[String(windowId)])) {
            mruTabIds = map[String(windowId)]
          }
        } catch {
          // Conservar historial en memoria
        }
      }
      const activeTab = tabs.find((t) => t.active)
      if (activeTab) {
        mruTabIds = recordMruActivation(mruTabIds, activeTab.id)
      }

      let thumbnailsByTabId = get().thumbnailsByTabId
      if (typeof chrome !== 'undefined' && chrome.storage?.session) {
        try {
          const rawThumbs =
            await chrome.storage.session.get<Record<string, unknown>>('nexo_tab_thumbnails_v1')
          const rawMap = rawThumbs['nexo_tab_thumbnails_v1'] as Record<string, string> | undefined
          if (rawMap && typeof rawMap === 'object') {
            const parsed: Record<number, string> = {}
            for (const [k, v] of Object.entries(rawMap)) {
              const id = Number.parseInt(k, 10)
              if (!Number.isNaN(id) && typeof v === 'string') {
                parsed[id] = v
              }
            }
            thumbnailsByTabId = parsed
          }
        } catch {
          // Conservar miniaturas previas
        }
      }

      const favoriteUrls = (get().persisted.favorites ?? []).map((f) => f.url)
      set({
        windowId,
        tabs,
        groups,
        mruTabIds,
        thumbnailsByTabId,
        memorySummary: computeMemorySummary(tabs, favoriteUrls)
      })
    },

    setActiveSection: (section) => set({ activeSection: section }),
    setCommandPaletteOpen: (open) =>
      set((state) => ({
        isCommandPaletteOpen: open,
        isMruSwitcherOpen: open ? false : state.isMruSwitcherOpen,
        isBackupModalOpen: open ? false : state.isBackupModalOpen
      })),
    setMruSwitcherOpen: (open) =>
      set((state) => ({
        isMruSwitcherOpen: open,
        isCommandPaletteOpen: open ? false : state.isCommandPaletteOpen,
        isBackupModalOpen: open ? false : state.isBackupModalOpen
      })),
    setBackupModalOpen: (open) =>
      set((state) => ({
        isBackupModalOpen: open,
        isCommandPaletteOpen: open ? false : state.isCommandPaletteOpen,
        isMruSwitcherOpen: open ? false : state.isMruSwitcherOpen
      })),
    dismissSessionBanner: () => set({ isSessionBannerDismissed: true }),
    quickSwitchPreviousTab: async () => {
      const { tabs, mruTabIds } = get()
      const prevId = getPreviousMruTabId(tabs, mruTabIds)
      if (prevId !== null) {
        await activateChromeTab(prevId)
        await get().refreshLiveTabs()
      }
    },
    openShortcutsSettings: async () => {
      await openChromeShortcutsSettings()
      showFeedback(
        'info',
        'En Atajos de teclado de Chrome puedes personalizar Alt+Q, Alt+Shift+Q y Ctrl+Shift+K.'
      )
    },
    openStartupSettings: async () => {
      await openChromeStartupSettings()
      showFeedback(
        'info',
        'En «Al iniciar», elige «Abrir todo como estaba antes de cerrar» para conservar sesiones de correo y pestañas.'
      )
    },
    openSiteDataSettings: async () => {
      await openChromeSiteDataSettings()
      showFeedback(
        'info',
        'Verifica que esté marcado «Permitir que los sitios guarden datos» (NO eliminar al cerrar las ventanas).'
      )
    },
    setAutoRestoreSessionOnStartup: async (enabled) => {
      const { persisted } = get()
      await commitPersisted({
        ...persisted,
        settings: {
          ...persisted.settings,
          autoRestoreSessionOnStartup: enabled
        }
      })
      showFeedback(
        'info',
        enabled
          ? 'Restauración automática activada: si Chrome se cierra por error, tus pestañas se reabrirán solas.'
          : 'Restauración automática desactivada (puedes restaurar manualmente desde Respaldo).'
      )
    },
    setKeepSessionsAcrossRestart: async (enabled) => {
      const { persisted } = get()
      await commitPersisted({
        ...persisted,
        settings: {
          ...persisted.settings,
          keepSessionsAcrossRestart: enabled
        }
      })
      showFeedback(
        'info',
        enabled
          ? 'Protección de sesiones activada: ChatGPT, Notion y correos se conservarán al cerrar con la X.'
          : 'Protección de cookies de sesión desactivada.'
      )
    },
    protectActiveSessionCookiesNow: async () => {
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
        return { updated: 0, failed: 0, remaining: 0 }
      }
      try {
        const res = await chrome.runtime.sendMessage<{
          ok?: boolean
          updated?: number
          failed?: number
          remaining?: number
        }>({ type: 'NEXO_SYNC_SESSION_COOKIES_NOW' })
        const updated = res?.updated ?? 0
        const failed = res?.failed ?? 0
        const remaining = res?.remaining ?? 0
        showFeedback(
          failed > 0 ? 'error' : 'info',
          updated > 0
            ? `Sesiones protegidas: ${updated} cookie(s) de sesión convertidas a persistentes (pendientes: ${remaining}).`
            : remaining === 0
              ? 'Todas tus sesiones activas ya están guardadas como persistentes en Chrome.'
              : `Quedan ${remaining} cookie(s) efímeras sin convertir (errores: ${failed}).`
        )
        return { updated, failed, remaining }
      } catch {
        showFeedback('error', 'No se pudo verificar el estado de cookies de sesión.')
        return { updated: 0, failed: 0, remaining: 0 }
      }
    },
    saveCurrentSessionBackupNow: async () => {
      const { persisted, tabs, groups } = get()
      const activeWs =
        persisted.workspaces.find((ws) => ws.id === persisted.activeWorkspaceId) ??
        persisted.workspaces[0]
      if (!activeWs) return false
      const snapshot = buildActiveSessionBackup(activeWs.id, activeWs.name, tabs, groups)
      if (!snapshot) {
        showFeedback('error', 'No hay pestañas web http(s) abiertas para guardar en este momento.')
        return false
      }
      await commitPersisted({
        ...persisted,
        lastSessionBackup: snapshot
      })
      const total = snapshot.pinnedTabs.length + snapshot.tabs.length
      showFeedback('info', `Sesión guardada manualmente (${total} pestaña(s) del espacio «${activeWs.name}»).`)
      return true
    },
    restoreLastSessionBackup: async () => {
      const { persisted, tabs } = get()
      const backup = persisted.lastSessionBackup
      if (!backup) {
        showFeedback('error', 'Todavía no hay ninguna sesión respaldada para restaurar.')
        return false
      }
      const restored = await restoreSessionBackupTabs(backup, tabs)
      set({ isSessionBannerDismissed: true })
      await get().refreshLiveTabs()
      showFeedback(
        'info',
        `Sesión restaurada: ${restored} pestaña(s) y colecciones del espacio «${backup.workspaceName}».`
      )
      return true
    },
    exportFullBackupJson: () => {
      const { persisted, tabs, groups } = get()
      return exportFullExtensionBackupToJson(persisted, tabs, groups)
    },
    importFullBackupJson: async (rawJson) => {
      const result = importFullExtensionBackupFromJson(rawJson)
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted(result.state)
      set({ isSessionBannerDismissed: false })
      showFeedback(
        'info',
        `Respaldo importado: ${result.summary.workspaces} espacio(s), ${result.summary.hiddenCollections} colección(es) oculta(s) y ${result.summary.tools} herramienta(s).`
      )
      return true
    },
    clearFeedback: () => set({ feedbackMessage: null }),

    toggleTheme: async () => {
      const { persisted } = get()
      const nextTheme: ThemeMode = persisted.settings.theme === 'dark' ? 'light' : 'dark'
      await commitPersisted({
        ...persisted,
        settings: { ...persisted.settings, theme: nextTheme }
      })
    },

    setAutoSuspendMinutes: async (minutes) => {
      const { persisted } = get()
      await commitPersisted({
        ...persisted,
        settings: { ...persisted.settings, autoSuspendMinutes: Math.max(0, Math.round(minutes)) }
      })
      showFeedback(
        'info',
        minutes === 0
          ? 'Auto-suspensión desactivada.'
          : `Auto-suspensión configurada en ${minutes} min.`
      )
    },

    activateTab: async (tabId) => {
      await activateChromeTab(tabId)
      await get().refreshLiveTabs()
    },

    closeTab: async (tabId) => {
      // Proteger la ventana de Chrome: nunca cerrar el navegador al cerrar la última pestaña
      const { tabs: liveTabs } = await queryCurrentWindowState()
      const target = liveTabs.find((t) => t.id === tabId)
      if (!target) {
        await get().refreshLiveTabs()
        return
      }

      if (liveTabs.length <= 1) {
        if (isReusableEmptyNewTabUrl(target.url)) {
          // Ya es la única pestaña y está vacía: mantener abierto el navegador y los Favoritos 3×3
          return
        }
        // Abrir primero una Nueva pestaña antes de cerrar la actual para que Chrome no se cierre
        await createChromeTab(undefined, true)
      }

      await closeChromeTabs(tabId)
      await get().refreshLiveTabs()
    },

    togglePinTab: async (tabId, currentPinned) => {
      await togglePinChromeTab(tabId, !currentPinned)
      await get().refreshLiveTabs()
    },

    newTab: async (url) => {
      await createChromeTab(url, true)
      await get().refreshLiveTabs()
    },

    duplicateTab: async (tabId) => {
      await duplicateChromeTab(tabId)
      await get().refreshLiveTabs()
    },

    moveTabToGroup: async (tabId, targetGroupId, targetPinned = false) => {
      const tab = get().tabs.find((t) => t.id === tabId)
      if (!tab) return
      try {
        await moveChromeTab({
          tabId: tab.id,
          currentlyPinned: tab.pinned,
          currentlyGroupId: tab.groupId,
          targetPinned,
          targetGroupId
        })
        await get().refreshLiveTabs()
      } catch {
        showFeedback('error', 'No se pudo mover la pestaña a ese destino.')
      }
    },

    reorderTabRelative: async (draggedTabId, targetTabId, position) => {
      if (draggedTabId === targetTabId) return
      const tabs = get().tabs
      const dragged = tabs.find((t) => t.id === draggedTabId)
      const target = tabs.find((t) => t.id === targetTabId)
      if (!dragged || !target) return

      const targetIndex = computeChromeMoveIndex(dragged.index, target.index, position)
      try {
        await moveChromeTab({
          tabId: dragged.id,
          currentlyPinned: dragged.pinned,
          currentlyGroupId: dragged.groupId,
          targetPinned: target.pinned,
          targetGroupId: target.pinned ? null : target.groupId >= 0 ? target.groupId : null,
          targetIndex
        })
        await get().refreshLiveTabs()
      } catch {
        showFeedback('error', 'No se pudo reordenar la pestaña.')
      }
    },

    openLeftPanelSettings: async () => {
      await openChromeAppearanceSettings()
      showFeedback(
        'info',
        'En Apariencia → Panel lateral, elige «Mostrar a la izquierda».'
      )
    },

    discardTab: async (tabId) => {
      const ok = await discardChromeTab(tabId)
      await get().refreshLiveTabs()
      if (ok) {
        showFeedback('info', 'Pestaña suspendida para liberar RAM.')
      }
    },

    discardAllInactiveTabs: async () => {
      const favoriteUrls = (get().persisted.favorites ?? []).map((f) => f.url)
      const eligible = get().tabs.filter((tab) => isTabEligibleForDiscard(tab, favoriteUrls))
      let discardedCount = 0
      for (const tab of eligible) {
        const ok = await discardChromeTab(tab.id)
        if (ok) discardedCount += 1
      }
      await get().refreshLiveTabs()
      showFeedback(
        'info',
        discardedCount > 0
          ? `Se suspendieron ${discardedCount} pestaña(s) inactiva(s) para liberar memoria.`
          : 'No había pestañas inactivas elegibles para suspender.'
      )
      return discardedCount
    },

    createCollectionFromActiveOrNew: async (name, color) => {
      const { tabs } = get()
      const activeUngrouped = tabs.find((t) => t.active && !t.pinned && t.groupId < 0)
      let targetTabId = activeUngrouped?.id ?? null
      if (targetTabId === null) {
        targetTabId = await createChromeTab(undefined, true)
      }
      if (targetTabId !== null) {
        await createChromeGroup([targetTabId], name, color)
        await get().refreshLiveTabs()
        showFeedback('info', `Colección «${name.trim() || 'Colección'}» creada.`)
      }
    },

    createCollectionFromTab: async (tabId, name, color) => {
      const tab = get().tabs.find((t) => t.id === tabId)
      if (!tab) return
      if (tab.pinned) {
        await togglePinChromeTab(tab.id, false)
      }
      await createChromeGroup([tab.id], name, color)
      await get().refreshLiveTabs()
      showFeedback('info', `Colección «${name.trim() || 'Colección'}» creada.`)
    },

    newTabInCollection: async (groupId) => {
      await createChromeTabInGroup(groupId)
      await get().refreshLiveTabs()
    },

    closeCollectionTabs: async (groupId) => {
      const { tabs } = get()
      const groupTabIds = tabs.filter((t) => t.groupId === groupId).map((t) => t.id)
      if (groupTabIds.length === 0) return
      if (groupTabIds.length === tabs.length) {
        await createChromeTab(undefined, true)
      }
      await closeChromeTabs(groupTabIds)
      await get().refreshLiveTabs()
      showFeedback('info', `Colección cerrada (${groupTabIds.length} pestañas).`)
    },

    renameOrRecolorCollection: async (groupId, patch) => {
      await updateChromeGroup(groupId, patch)
      await get().refreshLiveTabs()
    },

    addTabToCollection: async (tabId, groupId) => {
      await addTabToChromeGroup(tabId, groupId)
      await get().refreshLiveTabs()
    },

    removeTabFromCollection: async (tabId) => {
      await ungroupChromeTabs([tabId])
      await get().refreshLiveTabs()
    },

    ungroupCollection: async (groupId) => {
      const tabIds = get()
        .tabs.filter((t) => t.groupId === groupId)
        .map((t) => t.id)
      await ungroupChromeTabs(tabIds)
      await get().refreshLiveTabs()
    },

    hideCollection: async (groupId) => {
      const { persisted, tabs, groups } = get()
      const group = groups.find((g) => g.id === groupId)
      if (!group) return
      const groupTabs = tabs.filter((t) => t.groupId === groupId)
      const record = buildHiddenCollectionFromGroup(persisted.activeWorkspaceId, group, groupTabs)
      if (!record) {
        showFeedback(
          'error',
          'Esta colección no tiene pestañas web http(s) guardables para ocultar.'
        )
        return
      }

      // Evitar cerrar la ventana si todas las pestañas abiertas pertenecen a esta colección
      const remainingTabs = tabs.filter((t) => t.groupId !== groupId)
      if (remainingTabs.length === 0) {
        await createChromeTab(undefined, true)
      }

      await commitPersisted({
        ...persisted,
        hiddenCollections: [record, ...persisted.hiddenCollections]
      })
      await closeChromeTabs(groupTabs.map((t) => t.id))
      await get().refreshLiveTabs()
      showFeedback('info', `Colección «${record.name}» ocultada (${record.tabs.length} pestañas guardadas).`)
    },

    focusOnlyCollection: async (targetGroupId) => {
      const { persisted, tabs, groups } = get()
      const otherGroups = groups.filter((g) => g.id !== targetGroupId)
      if (otherGroups.length === 0) return

      const newHidden: HiddenCollectionRecord[] = []
      const tabIdsToClose: number[] = []

      for (const group of otherGroups) {
        const groupTabs = tabs.filter((t) => t.groupId === group.id)
        const record = buildHiddenCollectionFromGroup(persisted.activeWorkspaceId, group, groupTabs)
        if (record) {
          newHidden.push(record)
          tabIdsToClose.push(...groupTabs.map((t) => t.id))
        }
      }

      if (newHidden.length === 0) return

      await commitPersisted({
        ...persisted,
        hiddenCollections: [...newHidden, ...persisted.hiddenCollections]
      })
      await closeChromeTabs(tabIdsToClose)
      await updateChromeGroup(targetGroupId, { collapsed: false })
      await get().refreshLiveTabs()
      showFeedback('info', `Modo enfoque activo: ${newHidden.length} colección(es) enviada(s) a Ocultas.`)
    },

    restoreHiddenCollection: async (collectionId) => {
      const { persisted } = get()
      const target = persisted.hiddenCollections.find((c) => c.id === collectionId)
      if (!target) return

      await openSavedTabsWithGroups(target.tabs, {
        name: target.name,
        color: target.color
      })
      await commitPersisted({
        ...persisted,
        hiddenCollections: persisted.hiddenCollections.filter((c) => c.id !== collectionId)
      })
      await get().refreshLiveTabs()
      showFeedback('info', `Colección «${target.name}» restaurada.`)
    },

    restoreAllHiddenCollections: async () => {
      const { persisted } = get()
      const workspaceHidden = persisted.hiddenCollections.filter(
        (c) => c.workspaceId === persisted.activeWorkspaceId
      )
      if (workspaceHidden.length === 0) return

      for (const col of workspaceHidden) {
        await openSavedTabsWithGroups(col.tabs, { name: col.name, color: col.color })
      }
      await commitPersisted({
        ...persisted,
        hiddenCollections: persisted.hiddenCollections.filter(
          (c) => c.workspaceId !== persisted.activeWorkspaceId
        )
      })
      await get().refreshLiveTabs()
      showFeedback('info', `Se restauraron ${workspaceHidden.length} colección(es) oculta(s).`)
    },

    deleteHiddenCollection: async (collectionId) => {
      const { persisted } = get()
      await commitPersisted({
        ...persisted,
        hiddenCollections: persisted.hiddenCollections.filter((c) => c.id !== collectionId)
      })
    },

    createWorkspace: async (name, color) => {
      const { persisted } = get()
      const result = createWorkspaceRecord(persisted.workspaces, { name, color })
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({
        ...persisted,
        workspaces: result.workspaces
      })
      showFeedback('info', `Espacio «${result.workspace.name}» creado.`)
      return true
    },

    updateWorkspace: async (workspaceId, patch) => {
      const { persisted } = get()
      const result = updateWorkspaceRecord(persisted.workspaces, {
        workspaceId,
        name: patch.name,
        color: patch.color
      })
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({
        ...persisted,
        workspaces: result.workspaces
      })
      showFeedback('info', 'Espacio actualizado.')
      return true
    },

    switchWorkspace: async (targetWorkspaceId) => {
      const { persisted, tabs, groups, favoriteTabIdByFavId } = get()
      if (persisted.activeWorkspaceId === targetWorkspaceId) return
      const targetWorkspace = persisted.workspaces.find((ws) => ws.id === targetWorkspaceId)
      if (!targetWorkspace) return

      // Mapa inverso tabId -> favId para recordar a qué ficha 3×3 pertenecía cada pestaña fijada
      const favIdByTabId = new Map<number, string>()
      for (const [favId, linkedTabId] of Object.entries(favoriteTabIdByFavId)) {
        favIdByTabId.set(linkedTabId, favId)
      }

      // Guardar TODAS las pestañas del espacio saliente (fijadas/Favoritos + normales + colecciones)
      const outgoingPinnedSnapshots = buildPinnedSnapshotsFromTabs(tabs).map((snap) => {
        const matching = tabs.find((t) => t.pinned && t.url === snap.url)
        const linkedFavId = matching ? (favIdByTabId.get(matching.id) ?? null) : null
        return linkedFavId ? { ...snap, favoriteId: linkedFavId } : snap
      })
      const outgoingSnapshots = buildSnapshotsFromTabs(tabs, groups)
      const outgoingTabIds = tabs.map((t) => t.id)

      // Abrir primero las pestañas del espacio destino para nunca cerrar la ventana de Chrome
      const targetPinned = targetWorkspace.savedPinnedTabs ?? []
      const nextLinks: Record<string, number> = { ...favoriteTabIdByFavId }
      // Quitar enlaces de pestañas que vamos a cerrar del espacio saliente
      for (const outId of outgoingTabIds) {
        const linkedFav = favIdByTabId.get(outId)
        if (linkedFav) delete nextLinks[linkedFav]
      }

      let openedCount = 0
      for (let i = 0; i < targetPinned.length; i += 1) {
        const snap = targetPinned[i]
        if (isAllowedRemoteUrl(snap.url)) {
          const id = await createChromeTab(snap.url, i === 0 && targetWorkspace.savedTabs.length === 0, true)
          if (id !== null) {
            openedCount += 1
            if (snap.favoriteId) {
              nextLinks[snap.favoriteId] = id
            }
          }
        }
      }

      if (targetWorkspace.savedTabs.length > 0) {
        await openSavedTabsWithGroups(targetWorkspace.savedTabs)
        openedCount += targetWorkspace.savedTabs.length
      } else if (openedCount === 0) {
        await createChromeTab(undefined, true)
      }

      const updatedWorkspaces = persisted.workspaces.map((ws) => {
        if (ws.id === persisted.activeWorkspaceId) {
          return {
            ...ws,
            savedTabs: outgoingSnapshots,
            savedPinnedTabs: outgoingPinnedSnapshots
          }
        }
        if (ws.id === targetWorkspaceId) {
          return {
            ...ws,
            savedTabs: [],
            savedPinnedTabs: []
          }
        }
        return ws
      })

      await setFavoriteTabLinks(nextLinks)
      await commitPersisted({
        ...persisted,
        activeWorkspaceId: targetWorkspaceId,
        workspaces: updatedWorkspaces
      })

      if (outgoingTabIds.length > 0) {
        await closeChromeTabs(outgoingTabIds)
      }
      await get().refreshLiveTabs()
      showFeedback('info', `Flujo cambiado a «${targetWorkspace.name}».`)
    },

    deleteWorkspace: async (workspaceId) => {
      const { persisted } = get()
      const result = deleteWorkspaceRecord(persisted, workspaceId)
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted(result.state)
      showFeedback('info', 'Espacio de trabajo eliminado.')
      return true
    },

    addFavorite: async (input) => {
      const { persisted } = get()
      const activeWsId = persisted.activeWorkspaceId
      const current = persisted.favorites ?? []
      const wsFavorites = filterFavoritesForWorkspace(current, activeWsId)
      if (wsFavorites.length >= MAX_FAVORITE_SHORTCUTS) {
        showFeedback(
          'error',
          `Has alcanzado el límite máximo de ${MAX_FAVORITE_SHORTCUTS} favoritos en este espacio.`
        )
        return false
      }
      const normalizedUrl = normalizeFavoriteUrl(input.url)
      if (!normalizedUrl) {
        showFeedback('error', 'Solo se permiten direcciones válidas http:// o https://.')
        return false
      }
      const cleanTitle = input.title.trim().slice(0, 60)
      if (!cleanTitle) {
        showFeedback('error', 'Escribe un nombre para el favorito.')
        return false
      }
      if (wsFavorites.some((fav) => fav.url.toLowerCase() === normalizedUrl.toLowerCase())) {
        showFeedback('error', 'Esta página ya está fijada en los Favoritos de este espacio.')
        return false
      }
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 8)
          : Math.random().toString(36).slice(2, 10)
      const favorite: FavoriteShortcut = {
        id: `fav-${rand}`,
        title: cleanTitle,
        url: normalizedUrl,
        favicon: resolveFavoriteFavicon(normalizedUrl, input.favicon),
        workspaceId: activeWsId
      }
      await commitPersisted({
        ...persisted,
        favorites: [...current, favorite]
      })
      showFeedback('info', `«${favorite.title}» fijado en Favoritos.`)
      return true
    },

    updateFavorite: async (input) => {
      const { persisted } = get()
      const current = persisted.favorites ?? []
      const idx = current.findIndex((fav) => fav.id === input.favoriteId)
      if (idx === -1) return false

      const existing = current[idx]
      const existingWsId = existing.workspaceId ?? DEFAULT_WORKSPACE_ID
      const nextTitle =
        input.title !== undefined ? input.title.trim().slice(0, 60) : existing.title
      if (!nextTitle) {
        showFeedback('error', 'El nombre del favorito no puede estar vacío.')
        return false
      }
      let nextUrl = existing.url
      let nextFavicon = existing.favicon
      if (input.url !== undefined) {
        const normalized = normalizeFavoriteUrl(input.url)
        if (!normalized) {
          showFeedback('error', 'Solo se permiten direcciones válidas http:// o https://.')
          return false
        }
        if (
          current.some(
            (fav) =>
              fav.id !== existing.id &&
              (fav.workspaceId ?? DEFAULT_WORKSPACE_ID) === existingWsId &&
              fav.url.toLowerCase() === normalized.toLowerCase()
          )
        ) {
          showFeedback('error', 'Ya existe otro favorito con esa dirección en este espacio.')
          return false
        }
        nextUrl = normalized
        if (nextUrl !== existing.url) {
          nextFavicon = resolveFavoriteFavicon(nextUrl, null)
        }
      }

      const nextList = [...current]
      nextList[idx] = {
        ...existing,
        title: nextTitle,
        url: nextUrl,
        favicon: nextFavicon,
        workspaceId: existingWsId
      }
      await commitPersisted({
        ...persisted,
        favorites: nextList
      })
      showFeedback('info', 'Favorito actualizado.')
      return true
    },

    removeFavorite: async (favoriteId) => {
      const { persisted, favoriteTabIdByFavId } = get()
      const current = persisted.favorites ?? []
      if (favoriteId in favoriteTabIdByFavId) {
        const nextLinks = { ...favoriteTabIdByFavId }
        delete nextLinks[favoriteId]
        await setFavoriteTabLinks(nextLinks)
      }
      await commitPersisted({
        ...persisted,
        favorites: current.filter((fav) => fav.id !== favoriteId)
      })
      showFeedback('info', 'Favorito quitado.')
    },

    reorderFavorite: async (draggedFavoriteId, targetFavoriteId, position) => {
      const { persisted } = get()
      const current = persisted.favorites ?? []
      const reordered = reorderFavoriteList(current, draggedFavoriteId, targetFavoriteId, position)
      await commitPersisted({
        ...persisted,
        favorites: reordered
      })
    },

    pinTabToFavorites: async (tabId, insertRelativeTo) => {
      const { persisted, tabs } = get()
      const activeWsId = persisted.activeWorkspaceId
      const tab = tabs.find((item) => item.id === tabId)
      if (!tab) return false

      if (!isAllowedRemoteUrl(tab.url)) {
        showFeedback('error', 'Solo puedes fijar páginas web (http/https) en Favoritos.')
        return false
      }

      const current = persisted.favorites ?? []
      const wsFavorites = filterFavoritesForWorkspace(current, activeWsId)
      const existing = wsFavorites.find((fav) => doesTabUrlMatchFavorite(tab.url, fav.url))
      let nextList = [...current]
      let targetFavoriteId = existing?.id ?? null

      if (!targetFavoriteId) {
        if (wsFavorites.length >= MAX_FAVORITE_SHORTCUTS) {
          showFeedback(
            'error',
            `Has alcanzado el límite máximo de ${MAX_FAVORITE_SHORTCUTS} favoritos en este espacio.`
          )
          return false
        }
        const normalizedUrl = normalizeFavoriteUrl(tab.url)
        if (!normalizedUrl) {
          showFeedback('error', 'Solo se permiten direcciones válidas http:// o https://.')
          return false
        }
        const rand =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID().slice(0, 8)
            : Math.random().toString(36).slice(2, 10)
        const created: FavoriteShortcut = {
          id: `fav-${rand}`,
          title: (tab.title || extractFavoriteDisplayHost(normalizedUrl)).slice(0, 60),
          url: normalizedUrl,
          favicon: resolveFavoriteFavicon(normalizedUrl, tab.favicon),
          workspaceId: activeWsId
        }
        nextList = [...current, created]
        targetFavoriteId = created.id
      }

      if (
        insertRelativeTo &&
        targetFavoriteId &&
        targetFavoriteId !== insertRelativeTo.targetFavId
      ) {
        nextList = reorderFavoriteList(
          nextList,
          targetFavoriteId,
          insertRelativeTo.targetFavId,
          insertRelativeTo.position
        )
      }

      // Vincular explícitamente favId -> tabId para que nunca aparezca abajo aunque redirija
      if (targetFavoriteId) {
        await setFavoriteTabLinks({
          ...get().favoriteTabIdByFavId,
          [targetFavoriteId]: tab.id
        })
      }

      await commitPersisted({
        ...persisted,
        favorites: nextList
      })

      // Sacar de colección y fijar en Chrome para que la pestaña viva exclusivamente desde su ventanita 3×3
      try {
        if (tab.groupId >= 0) {
          await ungroupChromeTabs([tab.id])
        }
        if (!tab.pinned) {
          await togglePinChromeTab(tab.id, true)
        }
      } catch {
        // Ignorar si Chrome no permite fijar o desagrupar esta pestaña en ese instante
      }

      await get().refreshLiveTabs()
      showFeedback('info', `«${tab.title || 'Pestaña'}» fijado en Favoritos 3×3.`)
      return true
    },

    openFavorite: async (favoriteId, forceNewTab = false) => {
      const { persisted, tabs, favoriteTabIdByFavId } = get()
      const favorite = (persisted.favorites ?? []).find((fav) => fav.id === favoriteId)
      if (!favorite) return

      if (!forceNewTab) {
        // 1. Reutilizar primero la pestaña ya vinculada explícitamente por ID (inmune a redirecciones SSO)
        const linkedTabId = favoriteTabIdByFavId[favorite.id]
        const linkedTab =
          linkedTabId !== undefined ? tabs.find((tab) => tab.id === linkedTabId) : undefined
        if (linkedTab) {
          await activateChromeTab(linkedTab.id)
          await get().refreshLiveTabs()
          return
        }

        // 2. Respaldo: buscar si ya existe una pestaña abierta con el mismo servicio/URL
        const existingTab = tabs.find((tab) => doesTabUrlMatchFavorite(tab.url, favorite.url))
        if (existingTab) {
          await setFavoriteTabLinks({
            ...favoriteTabIdByFavId,
            [favorite.id]: existingTab.id
          })
          if (!existingTab.pinned) {
            try {
              if (existingTab.groupId >= 0) {
                await ungroupChromeTabs([existingTab.id])
              }
              await togglePinChromeTab(existingTab.id, true)
            } catch {
              // Ignorar si no se pudo fijar
            }
          }
          await activateChromeTab(existingTab.id)
          await get().refreshLiveTabs()
          return
        }

        // 3. Reutilizar la pestaña activa actual si es una "Nueva pestaña" vacía para no acumular pestañas abajo
        const activeTab = tabs.find((t) => t.active)
        if (
          activeTab &&
          !activeTab.pinned &&
          activeTab.groupId < 0 &&
          isReusableEmptyNewTabUrl(activeTab.url)
        ) {
          await setFavoriteTabLinks({
            ...favoriteTabIdByFavId,
            [favorite.id]: activeTab.id
          })
          await navigateAndPinChromeTab(activeTab.id, favorite.url)
          await get().refreshLiveTabs()
          return
        }
      }

      // 4. Crear nueva pestaña: fijada y vinculada al favorito si es apertura normal; normal si forceNewTab
      const createdId = await createChromeTab(favorite.url, true, !forceNewTab)
      if (!forceNewTab && createdId !== null) {
        await setFavoriteTabLinks({
          ...get().favoriteTabIdByFavId,
          [favorite.id]: createdId
        })
      }
      await get().refreshLiveTabs()
    },

    addToolCategory: async (name, color) => {
      const { persisted } = get()
      const result = addCategoryToLibrary(persisted.tools, { name, color })
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({ ...persisted, tools: result.library })
      showFeedback('info', `Categoría «${result.category.name}» creada.`)
      return true
    },

    deleteToolCategory: async (categoryId) => {
      const { persisted } = get()
      const result = deleteCategoryFromLibrary(persisted.tools, categoryId)
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({ ...persisted, tools: result.library })
      showFeedback('info', 'Categoría eliminada (sus herramientas se movieron a la primera categoría).')
      return true
    },

    reorderToolCategory: async (draggedCategoryId, targetCategoryId, position) => {
      const { persisted } = get()
      const nextTools = reorderToolCategoryInLibrary(
        persisted.tools,
        draggedCategoryId,
        targetCategoryId,
        position
      )
      if (nextTools === persisted.tools) return
      await commitPersisted({
        ...persisted,
        tools: nextTools
      })
    },

    addTool: async (input) => {
      const { persisted } = get()
      const result = addToolToLibrary(persisted.tools, input)
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({ ...persisted, tools: result.library })
      showFeedback('info', `Herramienta «${result.tool.name}» guardada.`)
      return true
    },

    updateTool: async (input) => {
      const { persisted } = get()
      const result = updateToolInLibrary(persisted.tools, input)
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({ ...persisted, tools: result.library })
      showFeedback('info', 'Herramienta actualizada.')
      return true
    },

    removeTool: async (toolId) => {
      const { persisted } = get()
      await commitPersisted({
        ...persisted,
        tools: removeToolFromLibrary(persisted.tools, toolId)
      })
      showFeedback('info', 'Herramienta eliminada.')
    },

    reorderTool: async (draggedToolId, targetToolId, position) => {
      const { persisted } = get()
      const nextTools = reorderToolInLibrary(persisted.tools, draggedToolId, targetToolId, position)
      if (nextTools === persisted.tools) return
      await commitPersisted({
        ...persisted,
        tools: nextTools
      })
    },

    exportToolsJson: () => exportToolsLibraryToJson(get().persisted.tools),

    importToolsJson: async (rawJson) => {
      const { persisted } = get()
      const result = importToolsLibraryFromJson(persisted.tools, rawJson)
      if (!result.ok) {
        showFeedback('error', result.error)
        return false
      }
      await commitPersisted({ ...persisted, tools: result.library })
      showFeedback(
        'info',
        `Importación completa: ${result.importedItems} herramienta(s) y ${result.importedCategories} categoría(s) nuevas.`
      )
      return true
    }
  }
})
