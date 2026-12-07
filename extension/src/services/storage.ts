import type { PersistedNexoExtensionState } from '../types/extension'
import { createDefaultToolsLibrary } from './toolsLibrary'
import { createDefaultPersistedState } from './workspacesAndCollections'

const STORAGE_KEY = 'nexo_extension_state_v1'

export async function loadPersistedExtensionState(): Promise<PersistedNexoExtensionState> {
  const fallback = createDefaultPersistedState()
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return fallback
  }

  try {
    const raw = await chrome.storage.local.get<Record<string, unknown>>(STORAGE_KEY)
    const candidate = raw[STORAGE_KEY] as Partial<PersistedNexoExtensionState> | undefined
    if (!candidate || typeof candidate !== 'object') {
      await chrome.storage.local.set({ [STORAGE_KEY]: fallback })
      return fallback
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
          : 30
    }

    const lastSessionBackup =
      candidate.lastSessionBackup &&
      typeof candidate.lastSessionBackup === 'object' &&
      Array.isArray(candidate.lastSessionBackup.tabs)
        ? candidate.lastSessionBackup
        : null

    return {
      version: 1,
      activeWorkspaceId,
      workspaces,
      hiddenCollections,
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
  await chrome.storage.local.set({ [STORAGE_KEY]: state })
}
