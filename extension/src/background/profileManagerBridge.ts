import {
  NATIVE_HOST_NAME,
  loadOrCreateLocalProfilePrefs,
  parseHostEnvelope,
  saveLocalProfilePrefs,
  type ChromeWindowDescriptor,
  type HostStateSnapshot,
  type LocalProfileManagerPrefs,
  type OutgoingEnvelope,
  type OutgoingHostCommand,
  type ProfileManagerRuntimeState
} from '../services/profileManagerProtocol'

const BACKOFF_STEPS_MS = [1500, 3000, 6000, 15000, 30000]

interface PendingRequest {
  resolve: (envelope: OutgoingEnvelope) => void
  timer: ReturnType<typeof setTimeout>
}

export interface ProfileManagerServiceApi {
  initialize: () => void
  getRuntimeState: () => Promise<ProfileManagerRuntimeState>
  sendCommand: (
    command: Omit<OutgoingHostCommand, 'installationId' | 'extensionId'>
  ) => Promise<OutgoingEnvelope>
  reconnect: () => Promise<ProfileManagerRuntimeState>
  updateLocalPrefs: (
    patch: Partial<Pick<LocalProfileManagerPrefs, 'showTabCounters' | 'showCompactBarWhenUnregistered'>>
  ) => Promise<LocalProfileManagerPrefs>
  scheduleStateSync: () => void
}

/**
 * Puente Native Messaging basado en eventos dentro del Service Worker MV3.
 * Nunca cambia automáticamente el perfil activo ni comparte URLs/títulos/credenciales.
 */
export function createProfileManagerService(
  broadcastToPanels: (message: unknown) => void
): ProfileManagerServiceApi {
  let nativePort: chrome.runtime.Port | null = null
  let nativeConnected = false
  let nativeError: string | null = null
  let latestSnapshot: HostStateSnapshot | null = null
  let localPrefs: LocalProfileManagerPrefs | null = null
  let reconnectAttempt = 0
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let syncTimer: ReturnType<typeof setTimeout> | null = null
  let initialized = false

  const pendingRequests = new Map<string, PendingRequest>()

  async function ensurePrefs(): Promise<LocalProfileManagerPrefs> {
    if (!localPrefs) {
      localPrefs = await loadOrCreateLocalProfilePrefs()
    }
    return localPrefs
  }

  function getExtensionId(): string {
    return typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime.id : ''
  }

  function buildRuntimeState(prefs: LocalProfileManagerPrefs): ProfileManagerRuntimeState {
    return {
      installationId: prefs.installationId,
      extensionId: getExtensionId(),
      nativeConnected,
      nativeError,
      snapshot: latestSnapshot,
      localPrefs: prefs
    }
  }

  async function notifyPanels(): Promise<void> {
    const prefs = await ensurePrefs()
    broadcastToPanels({
      type: 'NEXO_PM_STATE',
      state: buildRuntimeState(prefs)
    })
  }

  async function collectWindowDescriptors(): Promise<{
    windows: ChromeWindowDescriptor[]
    tabCount: number
    activeTabId: number | null
    isFocused: boolean
  }> {
    if (typeof chrome === 'undefined' || !chrome.windows?.getAll) {
      return { windows: [], tabCount: 0, activeTabId: null, isFocused: false }
    }

    try {
      const rawWindows = await chrome.windows.getAll({
        populate: true,
        windowTypes: ['normal']
      })

      const descriptors: ChromeWindowDescriptor[] = []
      let totalTabs = 0
      let activeTabId: number | null = null
      let anyFocused = false

      for (const win of rawWindows) {
        if (typeof win.id !== 'number') continue
        const tabs = Array.isArray(win.tabs) ? win.tabs : []
        const activeTab = tabs.find((t) => t.active && typeof t.id === 'number')
        totalTabs += tabs.length
        if (win.focused) {
          anyFocused = true
          if (typeof activeTab?.id === 'number') {
            activeTabId = activeTab.id
          }
        } else if (activeTabId === null && typeof activeTab?.id === 'number') {
          activeTabId = activeTab.id
        }

        // Solo metadatos técnicos geométricos y contadores (jamás URLs ni títulos)
        descriptors.push({
          windowId: win.id,
          focused: Boolean(win.focused),
          state: win.state ?? 'normal',
          left: typeof win.left === 'number' ? Math.round(win.left) : 0,
          top: typeof win.top === 'number' ? Math.round(win.top) : 0,
          width: typeof win.width === 'number' ? Math.round(win.width) : 0,
          height: typeof win.height === 'number' ? Math.round(win.height) : 0,
          tabCount: tabs.length,
          activeTabId: typeof activeTab?.id === 'number' ? activeTab.id : null
        })
      }

      return {
        windows: descriptors,
        tabCount: totalTabs,
        activeTabId,
        isFocused: anyFocused
      }
    } catch {
      return { windows: [], tabCount: 0, activeTabId: null, isFocused: false }
    }
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  function scheduleReconnect(): void {
    clearReconnectTimer()
    const delay = BACKOFF_STEPS_MS[Math.min(reconnectAttempt, BACKOFF_STEPS_MS.length - 1)]
    reconnectAttempt += 1
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      void connectNativeHost()
    }, delay)
  }

  function failAllPending(reason: string): void {
    for (const [reqId, pending] of pendingRequests.entries()) {
      clearTimeout(pending.timer)
      pending.resolve({
        type: 'error',
        requestId: reqId,
        ok: false,
        code: 'NATIVE_DISCONNECTED',
        message: reason
      })
    }
    pendingRequests.clear()
  }

  async function sendHelloAndSync(): Promise<void> {
    const prefs = await ensurePrefs()
    const winData = await collectWindowDescriptors()
    try {
      nativePort?.postMessage({
        type: 'hello',
        requestId: `hello_${Date.now()}`,
        installationId: prefs.installationId,
        extensionId: getExtensionId(),
        extensionVersion: '0.1.0'
      } satisfies OutgoingHostCommand)

      nativePort?.postMessage({
        type: 'sync_state',
        requestId: `sync_${Date.now()}`,
        installationId: prefs.installationId,
        extensionId: getExtensionId(),
        windows: winData.windows,
        tabCount: winData.tabCount,
        activeTabId: winData.activeTabId,
        isFocused: winData.isFocused
      } satisfies OutgoingHostCommand)
    } catch {
      // onDisconnect manejará la reconexión
    }
  }

  async function connectNativeHost(): Promise<boolean> {
    if (nativePort && nativeConnected) {
      return true
    }

    if (typeof chrome === 'undefined' || !chrome.runtime?.connectNative) {
      nativeConnected = false
      nativeError = 'API nativeMessaging no disponible en este entorno.'
      return false
    }

    clearReconnectTimer()

    try {
      const port = chrome.runtime.connectNative(NATIVE_HOST_NAME)
      nativePort = port
      nativeConnected = true
      nativeError = null
      reconnectAttempt = 0

      port.onMessage.addListener((rawMessage) => {
        const envelope = parseHostEnvelope(rawMessage)
        if (!envelope) return

        if (envelope.snapshot) {
          latestSnapshot = envelope.snapshot
        }

        if (envelope.requestId && pendingRequests.has(envelope.requestId)) {
          const pending = pendingRequests.get(envelope.requestId)!
          clearTimeout(pending.timer)
          pendingRequests.delete(envelope.requestId)
          pending.resolve(envelope)
        }

        void notifyPanels()
      })

      port.onDisconnect.addListener(() => {
        const errMsg =
          chrome.runtime.lastError?.message ??
          'El componente nativo Profile Manager Host no está instalado o no está en ejecución.'
        nativePort = null
        nativeConnected = false
        nativeError = errMsg
        failAllPending(errMsg)
        void notifyPanels()
        scheduleReconnect()
      })

      await sendHelloAndSync()
      await notifyPanels()
      return true
    } catch (err) {
      nativePort = null
      nativeConnected = false
      nativeError =
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el componente nativo Profile Manager Host.'
      await notifyPanels()
      scheduleReconnect()
      return false
    }
  }

  async function sendStateSyncNow(): Promise<void> {
    if (!nativePort || !nativeConnected) return
    const prefs = await ensurePrefs()
    const isRegistered = latestSnapshot?.profiles.some(
      (p) => p.installationId === prefs.installationId
    )
    if (!isRegistered) return

    const winData = await collectWindowDescriptors()
    try {
      nativePort.postMessage({
        type: 'sync_state',
        installationId: prefs.installationId,
        extensionId: getExtensionId(),
        windows: winData.windows,
        tabCount: winData.tabCount,
        activeTabId: winData.activeTabId,
        isFocused: winData.isFocused
      } satisfies OutgoingHostCommand)
    } catch {
      // onDisconnect gestionará la reconexión
    }
  }

  function scheduleStateSync(): void {
    if (!nativeConnected) return
    if (syncTimer !== null) {
      clearTimeout(syncTimer)
    }
    syncTimer = setTimeout(() => {
      syncTimer = null
      void sendStateSyncNow()
    }, 220)
  }

  async function sendCommand(
    command: Omit<OutgoingHostCommand, 'installationId' | 'extensionId'>
  ): Promise<OutgoingEnvelope> {
    const prefs = await ensurePrefs()

    if (!nativePort || !nativeConnected) {
      const reconnected = await connectNativeHost()
      if (!reconnected || !nativePort) {
        return {
          type: 'error',
          ok: false,
          code: 'NATIVE_HOST_OFFLINE',
          message:
            nativeError ??
            'El componente nativo Profile Manager Host no está conectado. Ejecuta el instalador de Windows para habilitarlo.'
        }
      }
    }

    const requestId = `req_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`
    let payload: OutgoingHostCommand = {
      ...command,
      requestId,
      installationId: prefs.installationId,
      extensionId: getExtensionId()
    }

    // Para registro explícito o sincronización, adjuntar geometría y conteo actual de ventanas del perfil
    if (command.type === 'register_profile' || command.type === 'sync_state') {
      const winData = await collectWindowDescriptors()
      payload = {
        ...payload,
        windows: winData.windows,
        tabCount: winData.tabCount,
        activeTabId: winData.activeTabId,
        isFocused: winData.isFocused
      }
    }

    return new Promise<OutgoingEnvelope>((resolve) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId)
        resolve({
          type: 'error',
          requestId,
          ok: false,
          code: 'REQUEST_TIMEOUT',
          message: 'El componente nativo tardó demasiado en responder.'
        })
      }, 6000)

      pendingRequests.set(requestId, { resolve, timer })

      try {
        nativePort!.postMessage(payload)
      } catch (err) {
        clearTimeout(timer)
        pendingRequests.delete(requestId)
        resolve({
          type: 'error',
          requestId,
          ok: false,
          code: 'POST_FAILED',
          message:
            err instanceof Error
              ? err.message
              : 'Error al enviar comando al componente nativo.'
        })
      }
    })
  }

  function initialize(): void {
    if (initialized) return
    initialized = true
    void connectNativeHost()

    if (typeof chrome !== 'undefined' && chrome.windows) {
      chrome.windows.onFocusChanged?.addListener(() => scheduleStateSync())
      chrome.windows.onCreated?.addListener(() => scheduleStateSync())
      chrome.windows.onRemoved?.addListener(() => scheduleStateSync())
      chrome.windows.onBoundsChanged?.addListener(() => scheduleStateSync())
    }
  }

  return {
    initialize,
    async getRuntimeState(): Promise<ProfileManagerRuntimeState> {
      const prefs = await ensurePrefs()
      if (!nativeConnected && reconnectAttempt === 0) {
        await connectNativeHost()
      }
      return buildRuntimeState(prefs)
    },
    sendCommand,
    async reconnect(): Promise<ProfileManagerRuntimeState> {
      reconnectAttempt = 0
      await connectNativeHost()
      const prefs = await ensurePrefs()
      return buildRuntimeState(prefs)
    },
    async updateLocalPrefs(patch): Promise<LocalProfileManagerPrefs> {
      const current = await ensurePrefs()
      const next: LocalProfileManagerPrefs = { ...current, ...patch }
      localPrefs = next
      await saveLocalProfilePrefs(next)
      await notifyPanels()
      return next
    },
    scheduleStateSync
  }
}
