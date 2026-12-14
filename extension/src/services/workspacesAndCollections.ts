import {
  DEFAULT_WORKSPACE_COLOR,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  GROUP_COLORS,
  MAX_WORKSPACES_PER_PROFILE
} from '@shared/constants'
import { isAllowedRemoteUrl } from '@shared/url'
import type {
  ChromeGroupColor,
  ExtensionMemorySummary,
  ExtensionWorkspaceRecord,
  HiddenCollectionRecord,
  LiveChromeGroup,
  LiveChromeTab,
  PersistedNexoExtensionState,
  SavedTabSnapshot
} from '../types/extension'
import { createDefaultToolsLibrary } from './toolsLibrary'

function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${rand}`
}

export function createDefaultPersistedState(now = Date.now()): PersistedNexoExtensionState {
  return {
    version: 1,
    activeWorkspaceId: DEFAULT_WORKSPACE_ID,
    workspaces: [
      {
        id: DEFAULT_WORKSPACE_ID,
        name: DEFAULT_WORKSPACE_NAME,
        color: DEFAULT_WORKSPACE_COLOR,
        savedTabs: [],
        createdAt: now
      }
    ],
    hiddenCollections: [],
    favorites: [],
    tools: createDefaultToolsLibrary(now),
    settings: {
      theme: 'light',
      autoSuspendMinutes: 0,
      autoRestoreSessionOnStartup: true,
      keepSessionsAcrossRestart: true
    },
    lastSessionBackup: null
  }
}

const SENSITIVE_SESSION_HOST_PATTERN =
  /(^|\.)(chatgpt\.com|openai\.com|notion\.com|notion\.so|notion\.site|sharepoint\.com|onedrive\.com|cloud\.microsoft|office\.com|msftauth\.net|mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.proton\.me|proton\.me|protonmail\.com|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|zoom\.us|web\.whatsapp\.com|discord\.com|app\.slack\.com|accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com)$/i

const SENSITIVE_SESSION_PREFIX_PATTERN =
  /^(webmail|correo|mail|zimbra|roundcube|exchange|login|sso|auth|signin|oauth|id)\./i

/**
 * Identifica URLs de correo web, videollamadas o inicios de sesión (SSO/OAuth)
 * que jamás deben suspenderse automáticamente con chrome.tabs.discard para evitar
 * recargas forzadas que cierren la sesión activa.
 */
export function isSensitiveSessionUrl(rawUrl: string): boolean {
  if (!isAllowedRemoteUrl(rawUrl)) return false
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    if (SENSITIVE_SESSION_HOST_PATTERN.test(host) || SENSITIVE_SESSION_PREFIX_PATTERN.test(host)) {
      return true
    }
    const pathLower = parsed.pathname.toLowerCase()
    if (
      pathLower.includes('/webmail') ||
      pathLower.includes('/owa') ||
      pathLower.includes('/roundcube') ||
      pathLower.includes('/zimbra')
    ) {
      return true
    }
    return false
  } catch {
    return false
  }
}

export function isTabEligibleForDiscard(
  tab: LiveChromeTab,
  protectedUrls?: readonly string[]
): boolean {
  if (tab.active || tab.pinned || tab.discarded || tab.audible) {
    return false
  }
  if (!isAllowedRemoteUrl(tab.url)) {
    return false
  }
  if (isSensitiveSessionUrl(tab.url)) {
    return false
  }
  if (protectedUrls && protectedUrls.length > 0) {
    try {
      const tabOrigin = new URL(tab.url).origin.toLowerCase()
      for (const favUrl of protectedUrls) {
        if (!isAllowedRemoteUrl(favUrl)) continue
        if (new URL(favUrl).origin.toLowerCase() === tabOrigin) {
          return false
        }
      }
    } catch {
      // Ignorar URLs malformadas en el listado auxiliar
    }
  }
  return true
}

export function computeMemorySummary(
  tabs: readonly LiveChromeTab[],
  protectedUrls?: readonly string[]
): ExtensionMemorySummary {
  let suspendedCount = 0
  let eligibleToSuspendCount = 0
  for (const tab of tabs) {
    if (tab.discarded) {
      suspendedCount += 1
    } else if (isTabEligibleForDiscard(tab, protectedUrls)) {
      eligibleToSuspendCount += 1
    }
  }
  return {
    totalTabs: tabs.length,
    activeInRam: Math.max(0, tabs.length - suspendedCount),
    suspendedCount,
    eligibleToSuspendCount
  }
}

export function createWorkspaceRecord(
  workspaces: readonly ExtensionWorkspaceRecord[],
  input: { name: string; color?: string }
):
  | { ok: true; workspace: ExtensionWorkspaceRecord; workspaces: ExtensionWorkspaceRecord[] }
  | { ok: false; error: string } {
  if (workspaces.length >= MAX_WORKSPACES_PER_PROFILE) {
    return {
      ok: false,
      error: `Has alcanzado el límite máximo de ${MAX_WORKSPACES_PER_PROFILE} espacios.`
    }
  }
  const cleanName = input.name.trim()
  if (!cleanName) {
    return { ok: false, error: 'Escribe un nombre para el espacio de trabajo.' }
  }
  const duplicate = workspaces.some(
    (ws) => ws.name.trim().toLowerCase() === cleanName.toLowerCase()
  )
  if (duplicate) {
    return { ok: false, error: 'Ya existe un espacio de trabajo con ese nombre.' }
  }

  const workspace: ExtensionWorkspaceRecord = {
    id: generateId('ws'),
    name: cleanName.slice(0, 40),
    color: input.color ?? GROUP_COLORS[workspaces.length % GROUP_COLORS.length],
    savedTabs: [],
    createdAt: Date.now()
  }

  return {
    ok: true,
    workspace,
    workspaces: [...workspaces, workspace]
  }
}

export function updateWorkspaceRecord(
  workspaces: readonly ExtensionWorkspaceRecord[],
  input: { workspaceId: string; name?: string; color?: string }
): { ok: true; workspaces: ExtensionWorkspaceRecord[] } | { ok: false; error: string } {
  const existing = workspaces.find((ws) => ws.id === input.workspaceId)
  if (!existing) {
    return { ok: false, error: 'No se encontró el espacio de trabajo.' }
  }

  let nextName = existing.name
  if (input.name !== undefined) {
    const cleanName = input.name.trim()
    if (!cleanName) {
      return { ok: false, error: 'El nombre del espacio no puede estar vacío.' }
    }
    const duplicate = workspaces.some(
      (ws) =>
        ws.id !== existing.id && ws.name.trim().toLowerCase() === cleanName.toLowerCase()
    )
    if (duplicate) {
      return { ok: false, error: 'Ya existe otro espacio con ese nombre.' }
    }
    nextName = cleanName.slice(0, 40)
  }

  const nextColor = input.color ?? existing.color

  return {
    ok: true,
    workspaces: workspaces.map((ws) =>
      ws.id === existing.id ? { ...ws, name: nextName, color: nextColor } : ws
    )
  }
}

/**
 * Calcula el índice exacto para chrome.tabs.move al arrastrar una pestaña antes o después de otra.
 */
export function computeChromeMoveIndex(
  draggedIndex: number,
  targetIndex: number,
  position: 'before' | 'after'
): number {
  const desired = position === 'before' ? targetIndex : targetIndex + 1
  if (draggedIndex < desired) {
    return Math.max(0, desired - 1)
  }
  return Math.max(0, desired)
}

export function deleteWorkspaceRecord(
  state: PersistedNexoExtensionState,
  workspaceId: string
): { ok: true; state: PersistedNexoExtensionState } | { ok: false; error: string } {
  if (state.workspaces.length <= 1) {
    return { ok: false, error: 'No puedes eliminar el último espacio de trabajo.' }
  }
  if (!state.workspaces.some((ws) => ws.id === workspaceId)) {
    return { ok: false, error: 'No se encontró el espacio de trabajo.' }
  }

  const remaining = state.workspaces.filter((ws) => ws.id !== workspaceId)
  const nextActiveId =
    state.activeWorkspaceId === workspaceId ? remaining[0].id : state.activeWorkspaceId

  return {
    ok: true,
    state: {
      ...state,
      activeWorkspaceId: nextActiveId,
      workspaces: remaining,
      hiddenCollections: state.hiddenCollections.filter((c) => c.workspaceId !== workspaceId),
      favorites: (state.favorites ?? []).filter(
        (fav) => (fav.workspaceId ?? DEFAULT_WORKSPACE_ID) !== workspaceId
      )
    }
  }
}

export function buildPinnedSnapshotsFromTabs(
  tabs: readonly LiveChromeTab[]
): SavedTabSnapshot[] {
  return tabs
    .filter((tab) => tab.pinned && isAllowedRemoteUrl(tab.url))
    .map((tab) => ({
      title: tab.title || tab.url,
      url: tab.url,
      favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null,
      groupName: null,
      groupColor: null
    }))
}

function isNewTabUrl(rawUrl: string): boolean {
  const lower = rawUrl.trim().toLowerCase()
  return (
    lower === '' ||
    lower === 'about:blank' ||
    lower.startsWith('chrome://newtab') ||
    lower.startsWith('edge://newtab') ||
    lower.startsWith('brave://newtab')
  )
}

export function buildSnapshotsFromTabs(
  tabs: readonly LiveChromeTab[],
  groups: readonly LiveChromeGroup[]
): SavedTabSnapshot[] {
  const groupById = new Map(groups.map((g) => [g.id, g]))
  const snapshots: SavedTabSnapshot[] = []
  for (const tab of tabs) {
    if (tab.pinned) continue
    const isRemote = isAllowedRemoteUrl(tab.url)
    const isNewTab = !isRemote && isNewTabUrl(tab.url)
    if (!isRemote && !isNewTab) continue
    const group = tab.groupId >= 0 ? groupById.get(tab.groupId) : undefined
    snapshots.push({
      title: isNewTab ? 'Nueva pestaña' : tab.title || tab.url,
      url: isNewTab ? '' : tab.url,
      favicon: isRemote ? tab.favicon : null,
      groupName: group ? group.title || 'Colección' : null,
      groupColor: group ? group.color : null
    })
  }
  return snapshots
}

export function buildHiddenCollectionFromGroup(
  workspaceId: string,
  group: LiveChromeGroup,
  groupTabs: readonly LiveChromeTab[]
): HiddenCollectionRecord | null {
  const safeTabs: SavedTabSnapshot[] = []
  for (const tab of groupTabs) {
    if (isAllowedRemoteUrl(tab.url)) {
      safeTabs.push({
        title: tab.title || tab.url,
        url: tab.url,
        favicon: tab.favicon
      })
    } else if (isNewTabUrl(tab.url)) {
      safeTabs.push({
        title: 'Nueva pestaña',
        url: '',
        favicon: null
      })
    }
  }

  if (safeTabs.length === 0) {
    return null
  }

  return {
    id: generateId('col'),
    workspaceId,
    name: group.title.trim() || 'Colección sin nombre',
    color: group.color as ChromeGroupColor,
    tabs: safeTabs,
    hiddenAt: Date.now()
  }
}
