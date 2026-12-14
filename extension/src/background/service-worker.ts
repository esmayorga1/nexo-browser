import { isAllowedRemoteUrl } from '@shared/url'
import {
  buildActiveSessionBackup,
  hasRecoverableSessionMismatch,
  normalizeBackupTabUrl
} from '../services/fullBackup'
import { recordMruActivation, removeMruTab } from '../services/mruHistory'
import { loadPersistedExtensionState, saveSessionBackupOnly } from '../services/storage'
import {
  queryBestNormalWindowState,
  restoreSessionBackupTabs
} from '../services/chromeTabsBridge'
import {
  countRemainingNormalSessionCookies,
  persistAllNormalSessionCookies,
  persistSingleSessionCookie,
  shouldPersistSessionCookie
} from '../services/sessionCookieKeeper'
import { isSensitiveSessionUrl } from '../services/workspacesAndCollections'
import { createProfileManagerService } from './profileManagerBridge'
import type {
  LocalProfileManagerPrefs,
  OutgoingHostCommand
} from '../services/profileManagerProtocol'

const MRU_STORAGE_KEY = 'nexo_mru_by_window_v1'
const THUMBNAILS_SESSION_KEY = 'nexo_tab_thumbnails_v1'
const STARTUP_RESTORE_SESSION_KEY = 'nexo_startup_restore_done_v1'
const AUTO_SUSPEND_ALARM = 'nexo-auto-suspend-sweep'
const CONTEXT_MENU_TOGGLE_ID = 'nexo-toggle-sidepanel'
const SIDEPANEL_PORT_PREFIX = 'nexo-sidepanel:'
const MAX_STORED_THUMBNAILS = 24

const openPanelsByWindow = new Map<number, chrome.runtime.Port>()
let sessionBackupTimer: ReturnType<typeof setTimeout> | null = null
let thumbnailCaptureTimer: ReturnType<typeof setTimeout> | null = null
let sessionCookieSyncTimer: ReturnType<typeof setTimeout> | null = null
let isRestoringStartupSession = false
let startupRestoreInFlight = false
const recentPersistedCookies = new Map<string, number>()
const pendingCookiePersistTimers = new Map<string, ReturnType<typeof setTimeout>>()

function broadcastToOpenPanels(message: unknown): void {
  for (const [winId, port] of openPanelsByWindow.entries()) {
    try {
      port.postMessage(message)
    } catch {
      openPanelsByWindow.delete(winId)
    }
  }
}

const profileManager = createProfileManagerService(broadcastToOpenPanels)

async function captureActiveTabThumbnail(windowId: number, tabId: number): Promise<void> {
  if (!chrome.storage?.session || !chrome.tabs?.captureVisibleTab) return
  try {
    const rawTabs = await chrome.tabs.query({ windowId, active: true })
    const active = rawTabs[0]
    if (!active || active.id !== tabId) return
    const tabUrl = active.url ?? ''
    if (!isAllowedRemoteUrl(tabUrl)) return

    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
      format: 'jpeg',
      quality: 35
    })
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return

    const raw = await chrome.storage.session.get<Record<string, unknown>>(THUMBNAILS_SESSION_KEY)
    const current =
      raw[THUMBNAILS_SESSION_KEY] && typeof raw[THUMBNAILS_SESSION_KEY] === 'object'
        ? { ...(raw[THUMBNAILS_SESSION_KEY] as Record<string, string>) }
        : {}

    const key = String(tabId)
    delete current[key]
    current[key] = dataUrl

    const keys = Object.keys(current)
    if (keys.length > MAX_STORED_THUMBNAILS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_STORED_THUMBNAILS)) {
        delete current[oldKey]
      }
    }

    await chrome.storage.session.set({ [THUMBNAILS_SESSION_KEY]: current })
  } catch {
    // Algunas pestañas protegidas o minimizadas no permiten captura visible
  }
}

function scheduleThumbnailCapture(windowId: number, tabId: number, delayMs = 350): void {
  if (thumbnailCaptureTimer !== null) {
    clearTimeout(thumbnailCaptureTimer)
  }
  thumbnailCaptureTimer = setTimeout(() => {
    thumbnailCaptureTimer = null
    void captureActiveTabThumbnail(windowId, tabId)
  }, delayMs)
}

async function removeTabThumbnail(tabId: number): Promise<void> {
  if (!chrome.storage?.session) return
  try {
    const raw = await chrome.storage.session.get<Record<string, unknown>>(THUMBNAILS_SESSION_KEY)
    const current = raw[THUMBNAILS_SESSION_KEY] as Record<string, string> | undefined
    if (!current || !(String(tabId) in current)) return
    const next = { ...current }
    delete next[String(tabId)]
    await chrome.storage.session.set({ [THUMBNAILS_SESSION_KEY]: next })
  } catch {
    // Ignorar errores transitorios
  }
}

async function captureActiveSessionBackup(): Promise<void> {
  if (isRestoringStartupSession) return
  try {
    const { tabs, groups } = await queryBestNormalWindowState()
    if (tabs.length === 0) return

    const state = await loadPersistedExtensionState()
    const activeWs =
      state.workspaces.find((ws) => ws.id === state.activeWorkspaceId) ?? state.workspaces[0]
    if (!activeWs) return

    const nextBackup = buildActiveSessionBackup(activeWs.id, activeWs.name, tabs, groups)
    if (!nextBackup) {
      // Nunca sobrescribir un respaldo real con una ventana vacía de solo "Nueva pestaña"
      return
    }

    // Guardar en la llave dedicada para no interferir jamás con Favoritos, Espacios o Herramientas
    await saveSessionBackupOnly(nextBackup)
  } catch {
    // No interrumpir el service worker ante errores transitorios de ventana cerrada
  }
}

function scheduleSessionBackup(): void {
  if (isRestoringStartupSession) return
  if (sessionBackupTimer !== null) {
    clearTimeout(sessionBackupTimer)
  }
  sessionBackupTimer = setTimeout(() => {
    sessionBackupTimer = null
    void captureActiveSessionBackup()
  }, 1000)
}

/**
 * Convierte a persistentes TODAS las cookies efímeras (`session: true`) del perfil normal
 * (ChatGPT, Notion .com/.so, OneDrive/SharePoint, Outlook, Gmail y cualquier SSO corporativo)
 * dentro del almacén nativo cifrado de Chrome para que sobrevivan al cierre con la X.
 */
async function syncSessionCookiesForActiveProfile(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.cookies) return
  try {
    const state = await loadPersistedExtensionState()
    if (state.settings.keepSessionsAcrossRestart === false) return

    const result = await persistAllNormalSessionCookies()
    if (chrome.storage?.session && (result.updated > 0 || result.failed > 0)) {
      await chrome.storage.session.set({
        nexo_persisted_cookies_stats_v1: {
          updated: result.updated,
          failed: result.failed,
          lastSyncAt: Date.now()
        }
      })
    }
  } catch {
    // Nunca interrumpir el service worker ante errores transitorios
  }
}

function scheduleSessionCookieSync(delayMs = 350): void {
  if (sessionCookieSyncTimer !== null) {
    clearTimeout(sessionCookieSyncTimer)
  }
  sessionCookieSyncTimer = setTimeout(() => {
    sessionCookieSyncTimer = null
    void syncSessionCookiesForActiveProfile()
  }, delayMs)
}

/**
 * Si Chrome se cerró por error y se vuelve a abrir vacío (solo "Nueva pestaña"),
 * restaura automáticamente todas las pestañas fijadas, pestañas abiertas, colecciones
 * y la última pestaña activa del respaldo. Se ejecuta como máximo 1 vez por arranque de Chrome.
 */
async function tryAutoRestoreSessionOnStartup(): Promise<void> {
  if (isRestoringStartupSession || startupRestoreInFlight) return
  if (!chrome.storage?.session) return

  startupRestoreInFlight = true
  try {
    const marker = await chrome.storage.session.get<Record<string, unknown>>(
      STARTUP_RESTORE_SESSION_KEY
    )
    if (marker[STARTUP_RESTORE_SESSION_KEY] === true) {
      return
    }

    const state = await loadPersistedExtensionState()
    if (state.settings.autoRestoreSessionOnStartup === false || !state.lastSessionBackup) {
      await chrome.storage.session.set({ [STARTUP_RESTORE_SESSION_KEY]: true })
      return
    }

    // Dar margen breve a Chrome para crear su ventana inicial y restaurar pestañas nativas si corresponde
    await new Promise((resolve) => setTimeout(resolve, 650))

    const { windowId, tabs } = await queryBestNormalWindowState()
    if (windowId === null) {
      // Aún no existe ventana normal abierta: NO marcar como hecho para que windows.onCreated lo intente
      return
    }

    await chrome.storage.session.set({ [STARTUP_RESTORE_SESSION_KEY]: true })

    if (!hasRecoverableSessionMismatch(tabs, state.lastSessionBackup)) {
      // Aunque Chrome ya restauró las pestañas (restore_on_startup: 1), sanar pestañas
      // atascadas en URLs caducadas de login.microsoftonline.com/.../authorize hacia la app real
      for (const tab of tabs) {
        const cleanedUrl = normalizeBackupTabUrl(tab.url)
        if (cleanedUrl !== tab.url && isAllowedRemoteUrl(cleanedUrl)) {
          try {
            await chrome.tabs.update(tab.id, { url: cleanedUrl })
          } catch {
            // Ignorar si la pestaña ya cambió
          }
        }
      }
      return
    }

    isRestoringStartupSession = true
    try {
      await restoreSessionBackupTabs(state.lastSessionBackup, tabs, windowId)
    } finally {
      isRestoringStartupSession = false
    }
  } catch {
    isRestoringStartupSession = false
  } finally {
    startupRestoreInFlight = false
  }
}

type MruMap = Record<string, number[]>

async function loadMruMap(): Promise<MruMap> {
  try {
    const raw = await chrome.storage.local.get<Record<string, unknown>>(MRU_STORAGE_KEY)
    const map = raw[MRU_STORAGE_KEY]
    if (map && typeof map === 'object') {
      return map as MruMap
    }
  } catch {
    // Ignorar errores transitorios
  }
  return {}
}

async function saveMruMap(map: MruMap): Promise<void> {
  try {
    await chrome.storage.local.set({ [MRU_STORAGE_KEY]: map })
  } catch {
    // Ignorar errores transitorios
  }
}

async function handleTabActivated(windowId: number, tabId: number): Promise<void> {
  const key = String(windowId)
  const map = await loadMruMap()
  const current = Array.isArray(map[key]) ? map[key] : []
  map[key] = recordMruActivation(current, tabId)
  await saveMruMap(map)
}

async function handleTabRemoved(windowId: number, tabId: number): Promise<void> {
  const key = String(windowId)
  const map = await loadMruMap()
  const current = Array.isArray(map[key]) ? map[key] : []
  if (!current.includes(tabId)) return
  map[key] = removeMruTab(current, tabId)
  await saveMruMap(map)
}

async function performQuickMruSwitch(preferredWindowId?: number): Promise<void> {
  try {
    let windowId = preferredWindowId
    if (typeof windowId !== 'number') {
      const currentWin = await chrome.windows.getCurrent()
      windowId = currentWin.id
    }
    if (typeof windowId !== 'number') return

    const rawTabs = await chrome.tabs.query({ windowId })
    if (rawTabs.length < 2) return

    const activeTab = rawTabs.find((t) => t.active && typeof t.id === 'number')
    const map = await loadMruMap()
    const historyIds = Array.isArray(map[String(windowId)]) ? map[String(windowId)] : []

    const validTabIds = new Set(
      rawTabs.map((t) => t.id).filter((id): id is number => typeof id === 'number')
    )

    // Buscar la primera pestaña del historial MRU distinta a la activa actual
    let targetTabId: number | null = null
    for (const id of historyIds) {
      if (id !== activeTab?.id && validTabIds.has(id)) {
        targetTabId = id
        break
      }
    }

    // Respaldo: usar lastAccessed de Chrome si aún no había historial previo
    if (targetTabId === null) {
      const fallback = rawTabs
        .filter((t): t is chrome.tabs.Tab & { id: number } => typeof t.id === 'number' && !t.active)
        .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
      targetTabId = fallback?.id ?? null
    }

    if (targetTabId !== null) {
      await chrome.tabs.update(targetTabId, { active: true })
    }
  } catch {
    // Ignorar errores si la ventana o pestaña se cerró
  }
}

async function openPanelAndNotify(messageType: string, windowId?: number): Promise<void> {
  try {
    if (typeof windowId === 'number') {
      await chrome.sidePanel.open({ windowId })
    } else {
      const current = await chrome.windows.getCurrent()
      if (typeof current.id === 'number') {
        await chrome.sidePanel.open({ windowId: current.id })
      }
    }
  } catch {
    // Si ya estaba abierto, solo enviamos el mensaje al panel
  }
  setTimeout(() => {
    void chrome.runtime.sendMessage({ type: messageType }).catch(() => {
      // El panel puede estar cargando todavía
    })
  }, 120)
}

async function configureSidePanelBehavior(): Promise<void> {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  } catch {
    // Algunos navegadores Chromium antiguos pueden no exponer setPanelBehavior
  }
}

function ensureAutoSuspendAlarm(): void {
  try {
    void chrome.alarms.create(AUTO_SUSPEND_ALARM, {
      delayInMinutes: 1,
      periodInMinutes: 1
    })
  } catch {
    // Ignorar si alarms no está disponible
  }
}

async function runAutoSuspendSweep(): Promise<void> {
  try {
    const state = await loadPersistedExtensionState()
    const thresholdMinutes = state.settings.autoSuspendMinutes ?? 0
    if (thresholdMinutes <= 0) {
      return
    }

    const favoriteOrigins = new Set<string>()
    for (const fav of state.favorites ?? []) {
      if (!isAllowedRemoteUrl(fav.url)) continue
      try {
        favoriteOrigins.add(new URL(fav.url).origin.toLowerCase())
      } catch {
        // Ignorar URLs inválidas
      }
    }

    const thresholdMs = thresholdMinutes * 60_000
    const now = Date.now()
    const tabs = await chrome.tabs.query({})

    for (const tab of tabs) {
      if (
        typeof tab.id !== 'number' ||
        tab.active ||
        tab.pinned ||
        tab.discarded ||
        tab.audible
      ) {
        continue
      }
      const tabUrl = tab.url ?? ''
      if (!isAllowedRemoteUrl(tabUrl)) {
        continue
      }
      // Nunca suspender correo web, SSO/autenticación, videollamadas ni Favoritos 3×3
      if (isSensitiveSessionUrl(tabUrl)) {
        continue
      }
      try {
        if (favoriteOrigins.has(new URL(tabUrl).origin.toLowerCase())) {
          continue
        }
      } catch {
        // Continuar
      }
      const lastAccessed = tab.lastAccessed ?? now
      if (now - lastAccessed >= thresholdMs) {
        try {
          await chrome.tabs.discard(tab.id)
        } catch {
          // La pestaña puede haberse cerrado o no ser descartable
        }
      }
    }
  } catch {
    // No interrumpir el service worker ante errores transitorios
  }
}

function ensureContextMenu(): void {
  if (!chrome.contextMenus) return
  try {
    chrome.contextMenus.removeAll(() => {
      try {
        chrome.contextMenus.create({
          id: CONTEXT_MENU_TOGGLE_ID,
          title: 'Mostrar / ocultar barra lateral Nexo (Alt+B)',
          contexts: ['page', 'frame', 'selection', 'link', 'image']
        })
      } catch {
        // Ignorar si ya existe en una recarga concurrente
      }
    })
  } catch {
    // Ignorar si contextMenus no está disponible
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (!port.name.startsWith(SIDEPANEL_PORT_PREFIX)) return
  const windowId = Number(port.name.slice(SIDEPANEL_PORT_PREFIX.length))
  if (!Number.isInteger(windowId)) return

  openPanelsByWindow.set(windowId, port)
  port.onDisconnect.addListener(() => {
    if (openPanelsByWindow.get(windowId) === port) {
      openPanelsByWindow.delete(windowId)
    }
  })
})

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_TOGGLE_ID) return
    const windowId = tab?.windowId
    if (typeof windowId !== 'number') return

    // Síncrono para preservar el gesto de usuario requerido por chrome.sidePanel.open
    const activePort = openPanelsByWindow.get(windowId)
    if (activePort) {
      try {
        activePort.postMessage({ type: 'NEXO_CLOSE_PANEL' })
        return
      } catch {
        openPanelsByWindow.delete(windowId)
      }
    }

    void chrome.sidePanel.open({ windowId }).catch(() => {
      // Ignorar si la ventana no admite panel lateral
    })
  })
}

chrome.runtime.onInstalled.addListener(() => {
  void configureSidePanelBehavior()
  ensureAutoSuspendAlarm()
  ensureContextMenu()
  profileManager.initialize()
})

chrome.runtime.onStartup?.addListener(() => {
  void tryAutoRestoreSessionOnStartup()
})

void configureSidePanelBehavior()
ensureAutoSuspendAlarm()
ensureContextMenu()
profileManager.initialize()
void tryAutoRestoreSessionOnStartup()
scheduleSessionCookieSync(1200)

// Detectar cierre de todas las ventanas del perfil con la X (incluso si Chrome sigue en segundo plano)
if (chrome.windows) {
  chrome.windows.onRemoved?.addListener(() => {
    void (async () => {
      try {
        const remaining = await chrome.windows.getAll({ windowTypes: ['normal'] })
        if (remaining.length === 0 && chrome.storage?.session) {
          await chrome.storage.session.set({ [STARTUP_RESTORE_SESSION_KEY]: false })
        }
      } catch {
        // Ignorar errores transitorios
      }
    })()
  })

  chrome.windows.onCreated?.addListener((win) => {
    if (win.type && win.type !== 'normal') return
    void (async () => {
      try {
        const normalWindows = await chrome.windows.getAll({ windowTypes: ['normal'] })
        if (normalWindows.length === 1) {
          await tryAutoRestoreSessionOnStartup()
        }
      } catch {
        // Ignorar errores transitorios
      }
    })()
  })
}

// Persistir DE INMEDIATO cualquier cookie de sesión nueva o actualizada (ChatGPT, Notion, Microsoft/Outlook, SSO)
// Nota: la clave de deduplicación incluye el tamaño y huella ligera del valor para que
// un reemplazo real de token (p. ej. ESTSAUTH tras MFA en login.microsoftonline.com)
// NUNCA sea bloqueado por el cooldown de una escritura anterior.
function quickValueFingerprint(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${value.length}:${(hash >>> 0).toString(16)}`
}

if (chrome.cookies?.onChanged) {
  chrome.cookies.onChanged.addListener((changeInfo) => {
    const cookie = changeInfo.cookie
    const cookieSlotKey = `${cookie.storeId}|${cookie.domain}|${cookie.path}|${cookie.name}|${cookie.partitionKey?.topLevelSite ?? ''}`

    // Si el sitio eliminó o actualizó una cookie, cancelar cualquier escritura pendiente de esa ranura
    // para jamás resucitar cookies borradas ni sobrescribir tokens recién rotados durante OAuth/SSO.
    const existingTimer = pendingCookiePersistTimers.get(cookieSlotKey)
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer)
      pendingCookiePersistTimers.delete(cookieSlotKey)
    }

    if (changeInfo.removed) return
    if (!shouldPersistSessionCookie(cookie)) return

    const valueKey = `${cookieSlotKey}|${quickValueFingerprint(cookie.value)}`
    const now = Date.now()
    const last = recentPersistedCookies.get(valueKey)
    if (last && now - last < 10_000) return

    const timer = setTimeout(() => {
      pendingCookiePersistTimers.delete(cookieSlotKey)
      recentPersistedCookies.set(valueKey, Date.now())
      if (recentPersistedCookies.size > 800) {
        recentPersistedCookies.clear()
      }

      void (async () => {
        try {
          const state = await loadPersistedExtensionState()
          if (state.settings.keepSessionsAcrossRestart === false) return
          await persistSingleSessionCookie(cookie)
        } catch {
          // Ignorar errores transitorios
        }
      })()
    }, 700)

    pendingCookiePersistTimers.set(cookieSlotKey, timer)
  })
}

chrome.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
  const message = rawMessage as {
    type?: string
    command?: Omit<OutgoingHostCommand, 'installationId' | 'extensionId'>
    patch?: Partial<Pick<LocalProfileManagerPrefs, 'showTabCounters' | 'showCompactBarWhenUnregistered'>>
  } | null

  if (!message || typeof message.type !== 'string') {
    return
  }

  if (message.type === 'NEXO_PM_GET_STATE') {
    void profileManager.getRuntimeState().then((state) => sendResponse({ ok: true, state }))
    return true
  }

  if (message.type === 'NEXO_PM_RECONNECT') {
    void profileManager.reconnect().then((state) => sendResponse({ ok: true, state }))
    return true
  }

  if (message.type === 'NEXO_PM_UPDATE_LOCAL_PREFS' && message.patch) {
    void profileManager
      .updateLocalPrefs(message.patch)
      .then((localPrefs) => sendResponse({ ok: true, localPrefs }))
    return true
  }

  if (message.type === 'NEXO_PM_COMMAND' && message.command) {
    void profileManager.sendCommand(message.command).then((result) => sendResponse({ ok: true, result }))
    return true
  }

  if (message.type === 'NEXO_SYNC_SESSION_COOKIES_NOW') {
    void (async () => {
      try {
        const res = await persistAllNormalSessionCookies()
        const remaining = await countRemainingNormalSessionCookies()
        sendResponse({ ok: true, updated: res.updated, failed: res.failed, remaining })
      } catch {
        sendResponse({ ok: false, updated: 0, failed: 0, remaining: 0 })
      }
    })()
    return true
  }
})

chrome.tabs.onActivated.addListener((activeInfo) => {
  void handleTabActivated(activeInfo.windowId, activeInfo.tabId)
  scheduleThumbnailCapture(activeInfo.windowId, activeInfo.tabId, 280)
  scheduleSessionBackup()
  profileManager.scheduleStateSync()
})

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  void handleTabRemoved(removeInfo.windowId, tabId)
  void removeTabThumbnail(tabId)
  if (removeInfo.isWindowClosing) {
    // Jamás sobrescribir el respaldo mientras Chrome cierra la ventana y destruye pestañas una a una
    if (sessionBackupTimer !== null) {
      clearTimeout(sessionBackupTimer)
      sessionBackupTimer = null
    }
  } else {
    scheduleSessionBackup()
  }
  profileManager.scheduleStateSync()
})

chrome.tabs.onCreated.addListener(() => {
  scheduleSessionBackup()
  profileManager.scheduleStateSync()
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') {
    if (tab.active) {
      scheduleThumbnailCapture(tab.windowId, tabId, 450)
    }
    if (!tab.incognito && isAllowedRemoteUrl(tab.url ?? '')) {
      scheduleSessionCookieSync(900)
    }
  }
  if ('url' in changeInfo || 'pinned' in changeInfo || 'groupId' in changeInfo || 'title' in changeInfo) {
    scheduleSessionBackup()
  }
})

chrome.tabs.onMoved.addListener(() => {
  scheduleSessionBackup()
})

if (chrome.tabGroups) {
  chrome.tabGroups.onCreated.addListener(() => scheduleSessionBackup())
  chrome.tabGroups.onUpdated.addListener(() => scheduleSessionBackup())
  chrome.tabGroups.onRemoved.addListener(() => scheduleSessionBackup())
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-command-palette') {
    void openPanelAndNotify('NEXO_OPEN_COMMAND_PALETTE', tab?.windowId)
    return
  }

  if (command === 'mru-quick-switch') {
    void performQuickMruSwitch(tab?.windowId)
    return
  }

  if (command === 'open-mru-switcher') {
    void openPanelAndNotify('NEXO_OPEN_MRU_SWITCHER', tab?.windowId)
    return
  }

  if (command === 'restore-all-profile-windows') {
    void profileManager.sendCommand({ type: 'restore_all_windows' })
    return
  }

  if (command === 'open-profile-settings') {
    void openPanelAndNotify('NEXO_OPEN_PROFILE_SETTINGS', tab?.windowId)
  }
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTO_SUSPEND_ALARM) {
    void runAutoSuspendSweep()
    void captureActiveSessionBackup()
    void syncSessionCookiesForActiveProfile()
  }
})
