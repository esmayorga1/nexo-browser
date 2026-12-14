import { create } from 'zustand'
import {
  createDefaultLocalProfilePrefs,
  sanitizeProfileDisplayName,
  type HostStateSnapshot,
  type LocalProfileManagerPrefs,
  type OutgoingEnvelope,
  type OutgoingHostCommand,
  type ProfileManagerRuntimeState,
  type ProfileStartupBehavior,
  type ProfileWindowMode
} from '../services/profileManagerProtocol'

interface ProfileManagerStore {
  isLoaded: boolean
  isBusy: boolean
  installationId: string
  extensionId: string
  nativeConnected: boolean
  nativeError: string | null
  snapshot: HostStateSnapshot | null
  localPrefs: LocalProfileManagerPrefs
  isSettingsOpen: boolean
  feedback: { kind: 'info' | 'error'; text: string } | null

  initialize: () => () => void
  applyRuntimeState: (state: ProfileManagerRuntimeState) => void
  setSettingsOpen: (open: boolean) => void
  clearFeedback: () => void
  reconnectNative: () => Promise<void>
  registerCurrentProfile: (name: string, color: string, avatar: string) => Promise<boolean>
  unregisterProfile: (targetInstallationId?: string) => Promise<boolean>
  switchToProfile: (targetInstallationId: string) => Promise<boolean>
  setWindowMode: (mode: ProfileWindowMode) => Promise<boolean>
  showAllWindowsTemporarily: () => Promise<boolean>
  restoreAllWindows: () => Promise<boolean>
  updateProfileMeta: (
    targetInstallationId: string,
    patch: { name?: string; color?: string; avatar?: string }
  ) => Promise<boolean>
  reorderProfiles: (orderedInstallationIds: string[]) => Promise<boolean>
  setManagerEnabled: (enabled: boolean) => Promise<boolean>
  setStartupBehavior: (behavior: ProfileStartupBehavior) => Promise<boolean>
  setWindowsAutostart: (enabled: boolean) => Promise<boolean>
  setShowTabCounters: (show: boolean) => Promise<void>
  setShowCompactBarWhenUnregistered: (show: boolean) => Promise<void>
}

async function sendSwCommand(
  command: Omit<OutgoingHostCommand, 'installationId' | 'extensionId'>
): Promise<OutgoingEnvelope> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return {
      type: 'error',
      ok: false,
      code: 'NO_RUNTIME',
      message: 'API de extensión Chrome no disponible.'
    }
  }
  try {
    const res = await chrome.runtime.sendMessage<{ ok?: boolean; result?: OutgoingEnvelope }>({
      type: 'NEXO_PM_COMMAND',
      command
    })
    if (res?.result) {
      return res.result
    }
    return {
      type: 'error',
      ok: false,
      code: 'EMPTY_RESPONSE',
      message: 'El Service Worker no devolvió respuesta.'
    }
  } catch (err) {
    return {
      type: 'error',
      ok: false,
      code: 'SW_UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Error comunicando con el Service Worker.'
    }
  }
}

export const useProfileManagerStore = create<ProfileManagerStore>((set, get) => {
  const runHostCommand = async (
    command: Omit<OutgoingHostCommand, 'installationId' | 'extensionId'>,
    successToast?: string
  ): Promise<boolean> => {
    set({ isBusy: true })
    const result = await sendSwCommand(command)
    set((state) => ({
      isBusy: false,
      nativeConnected:
        result.code === 'NATIVE_HOST_OFFLINE' || result.code === 'NATIVE_DISCONNECTED'
          ? false
          : state.nativeConnected || result.ok,
      nativeError:
        result.code === 'NATIVE_HOST_OFFLINE' || result.code === 'NATIVE_DISCONNECTED'
          ? result.message
          : result.ok
            ? null
            : state.nativeError,
      snapshot: result.snapshot ?? state.snapshot,
      feedback: result.ok
        ? successToast || result.message
          ? { kind: 'info', text: successToast ?? result.message }
          : null
        : { kind: 'error', text: result.message || 'No se pudo completar la operación.' }
    }))
    return result.ok
  }

  return {
    isLoaded: false,
    isBusy: false,
    installationId: '',
    extensionId: typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime.id : '',
    nativeConnected: false,
    nativeError: null,
    snapshot: null,
    localPrefs: createDefaultLocalProfilePrefs(),
    isSettingsOpen: false,
    feedback: null,

    applyRuntimeState(runtimeState) {
      set({
        isLoaded: true,
        installationId: runtimeState.installationId,
        extensionId: runtimeState.extensionId,
        nativeConnected: runtimeState.nativeConnected,
        nativeError: runtimeState.nativeError,
        snapshot: runtimeState.snapshot,
        localPrefs: runtimeState.localPrefs
      })
    },

    initialize() {
      let active = true

      const loadInitial = async (): Promise<void> => {
        if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
          if (active) set({ isLoaded: true })
          return
        }
        try {
          const res = await chrome.runtime.sendMessage<{
            ok?: boolean
            state?: ProfileManagerRuntimeState
          }>({ type: 'NEXO_PM_GET_STATE' })
          if (active && res?.state) {
            get().applyRuntimeState(res.state)
          } else if (active) {
            set({ isLoaded: true })
          }
        } catch {
          if (active) set({ isLoaded: true })
        }
      }

      void loadInitial()

      const onRuntimeMessage = (raw: unknown): void => {
        const msg = raw as { type?: string } | null
        if (msg?.type === 'NEXO_OPEN_PROFILE_SETTINGS') {
          set({ isSettingsOpen: true })
        }
      }

      chrome?.runtime?.onMessage?.addListener(onRuntimeMessage)

      return () => {
        active = false
        chrome?.runtime?.onMessage?.removeListener(onRuntimeMessage)
      }
    },

    setSettingsOpen(open) {
      set({ isSettingsOpen: open })
    },

    clearFeedback() {
      set({ feedback: null })
    },

    async reconnectNative() {
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return
      set({ isBusy: true })
      try {
        const res = await chrome.runtime.sendMessage<{
          ok?: boolean
          state?: ProfileManagerRuntimeState
        }>({ type: 'NEXO_PM_RECONNECT' })
        if (res?.state) {
          get().applyRuntimeState(res.state)
          set({
            isBusy: false,
            feedback: res.state.nativeConnected
              ? { kind: 'info', text: 'Conexión restablecida con Profile Manager Host.' }
              : {
                  kind: 'error',
                  text:
                    res.state.nativeError ??
                    'El componente nativo no respondió. Verifica que esté instalado.'
                }
          })
          return
        }
      } catch {
        // Manejado abajo
      }
      set({
        isBusy: false,
        feedback: { kind: 'error', text: 'No se pudo reconectar con el componente nativo.' }
      })
    },

    async registerCurrentProfile(name, color, avatar) {
      return runHostCommand({
        type: 'register_profile',
        name: sanitizeProfileDisplayName(name),
        color,
        avatar
      })
    },

    async unregisterProfile(targetInstallationId) {
      return runHostCommand({
        type: 'unregister_profile',
        targetInstallationId: targetInstallationId ?? get().installationId
      })
    },

    async switchToProfile(targetInstallationId) {
      if (targetInstallationId === get().installationId && get().snapshot?.activeProfileId === targetInstallationId) {
        return true
      }
      return runHostCommand({
        type: 'switch_profile',
        targetInstallationId
      })
    },

    async setWindowMode(mode) {
      return runHostCommand({
        type: 'set_mode',
        mode
      })
    },

    async showAllWindowsTemporarily() {
      return runHostCommand({
        type: 'show_all_temporarily'
      })
    },

    async restoreAllWindows() {
      return runHostCommand({
        type: 'restore_all_windows'
      })
    },

    async updateProfileMeta(targetInstallationId, patch) {
      return runHostCommand({
        type: 'update_profile_meta',
        targetInstallationId,
        name: patch.name !== undefined ? sanitizeProfileDisplayName(patch.name) : undefined,
        color: patch.color,
        avatar: patch.avatar
      })
    },

    async reorderProfiles(orderedInstallationIds) {
      return runHostCommand({
        type: 'reorder_profiles',
        orderedInstallationIds
      })
    },

    async setManagerEnabled(enabled) {
      return runHostCommand(
        {
          type: 'set_preferences',
          enabled
        },
        enabled
          ? 'Gestor unificado de perfiles activado.'
          : 'Gestor desactivado y todas las ventanas restauradas.'
      )
    },

    async setStartupBehavior(startupBehavior) {
      return runHostCommand({
        type: 'set_preferences',
        startupBehavior
      })
    },

    async setWindowsAutostart(windowsAutostart) {
      return runHostCommand(
        {
          type: 'set_preferences',
          windowsAutostart
        },
        windowsAutostart
          ? 'Inicio automático con Windows habilitado.'
          : 'Inicio automático con Windows deshabilitado.'
      )
    },

    async setShowTabCounters(showTabCounters) {
      const next = { ...get().localPrefs, showTabCounters }
      set({ localPrefs: next })
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        try {
          await chrome.runtime.sendMessage({
            type: 'NEXO_PM_UPDATE_LOCAL_PREFS',
            patch: { showTabCounters }
          })
        } catch {
          // Ignorar si el Service Worker está reiniciando
        }
      }
    },

    async setShowCompactBarWhenUnregistered(showCompactBarWhenUnregistered) {
      const next = { ...get().localPrefs, showCompactBarWhenUnregistered }
      set({ localPrefs: next })
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        try {
          await chrome.runtime.sendMessage({
            type: 'NEXO_PM_UPDATE_LOCAL_PREFS',
            patch: { showCompactBarWhenUnregistered }
          })
        } catch {
          // Ignorar si el Service Worker está reiniciando
        }
      }
    }
  }
})
