import type { ActiveSessionBackup, FavoriteShortcut, PersistedNexoExtensionState } from '../types/extension'
import { createDefaultToolsLibrary } from './toolsLibrary'
import { createDefaultPersistedState } from './workspacesAndCollections'

export const STORAGE_KEY = 'nexo_extension_state_v1'
export const FAVORITES_STORAGE_KEY = 'nexo_favorites_v1'
export const SESSION_BACKUP_STORAGE_KEY = 'nexo_session_backup_v1'

export async function loadPersistedExtensionState(): Promise<PersistedNexoExtensionState> {
  const fallback = createDefaultPersistedState()
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return fallback
  }

  try {
    const raw = await chrome.storage.local.get<Record<string, unknown>>([
      STORAGE_KEY,
      FAVORITES_STORAGE_KEY,
      SESSION_BACKUP_STORAGE_KEY
    ])
    const candidate = raw[STORAGE_KEY] as Partial<PersistedNexoExtensionState> | undefined
    const dedicatedFavorites = raw[FAVORITES_STORAGE_KEY]
    const dedicatedBackup = raw[SESSION_BACKUP_STORAGE_KEY] as ActiveSessionBackup | null | undefined

    if (!candidate || typeof candidate !== 'object') {
      const initial: PersistedNexoExtensionState = {
        ...fallback,
        favorites: Array.isArray(dedicatedFavorites)
          ? (dedicatedFavorites as FavoriteShortcut[])
          : fallback.favorites,
        lastSessionBackup:
          dedicatedBackup && typeof dedicatedBackup === 'object' && Array.isArray(dedicatedBackup.tabs)
            ? dedicatedBackup
            : fallback.lastSessionBackup
      }
      await chrome.storage.local.set({ [STORAGE_KEY]: initial })
      return initial
    }

    const workspaces =
      Array.isArray(candidate.workspaces) && candidate.workspaces.length > 0
        ? candidate.workspaces
        : fallback.workspaces

    const activeWorkspaceId = workspaces.some((ws) => ws.id === candidate.activeWorkspaceId)
      ? candidate.activeWorkspaceId!
      : workspaces[0].id

    const hiddenCollections = Array.isArray(candidate.hiddenCollections)
      ? candidate.hiddenCollections
      : []

    // Priorizar la llave dedicada de Favoritos (inmune a escrituras en segundo plano del Service Worker)
    const favorites = Array.isArray(dedicatedFavorites)
      ? (dedicatedFavorites as FavoriteShortcut[])
      : Array.isArray(candidate.favorites)
        ? candidate.favorites
        : []

    const tools =
      candidate.tools &&
      Array.isArray(candidate.tools.categories) &&
      candidate.tools.categories.length > 0 &&
      Array.isArray(candidate.tools.items)
        ? candidate.tools
        : createDefaultToolsLibrary()

    const settings = {
      theme: candidate.settings?.theme === 'dark' ? ('dark' as const) : ('light' as const),
      autoSuspendMinutes:
        typeof candidate.settings?.autoSuspendMinutes === 'number' &&
        candidate.settings.autoSuspendMinutes >= 0
          ? candidate.settings.autoSuspendMinutes
          : 0,
      autoRestoreSessionOnStartup: candidate.settings?.autoRestoreSessionOnStartup !== false,
      keepSessionsAcrossRestart: candidate.settings?.keepSessionsAcrossRestart !== false
    }

    const backupSource = dedicatedBackup !== undefined ? dedicatedBackup : candidate.lastSessionBackup
    const lastSessionBackup =
      backupSource &&
      typeof backupSource === 'object' &&
      Array.isArray(backupSource.tabs)
        ? backupSource
        : null

    return {
      version: 1,
      activeWorkspaceId,
      workspaces,
      hiddenCollections,
      favorites,
      tools,
      settings,
      lastSessionBackup
    }
  } catch {
    return fallback
  }
}

export async function savePersistedExtensionState(
  state: PersistedNexoExtensionState
): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return
  }
  await chrome.storage.local.set({
    [STORAGE_KEY]: state,
    [FAVORITES_STORAGE_KEY]: state.favorites ?? [],
    [SESSION_BACKUP_STORAGE_KEY]: state.lastSessionBackup ?? null
  })
}

/**
 * Guarda únicamente el respaldo de sesión en su propia llave aislada para que el
 * Service Worker jamás pueda sobrescribir Favoritos, Espacios ni Herramientas.
 */
export async function saveSessionBackupOnly(backup: ActiveSessionBackup): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return
  }
  await chrome.storage.local.set({
    [SESSION_BACKUP_STORAGE_KEY]: backup
  })
}
