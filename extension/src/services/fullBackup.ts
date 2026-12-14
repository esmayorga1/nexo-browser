import { z } from 'zod'
import { DEFAULT_WORKSPACE_ID } from '@shared/constants'
import {
  MAX_FAVORITE_SHORTCUTS_TOTAL,
  normalizeFavoriteUrl,
  resolveFavoriteFavicon,
  type FavoriteShortcut
} from '@shared/favorites'
import { isAllowedRemoteUrl } from '@shared/url'
import { accentColorSchema } from '@shared/validation'
import type {
  ActiveSessionBackup,
  ChromeGroupColor,
  ExtensionWorkspaceRecord,
  HiddenCollectionRecord,
  LiveChromeGroup,
  LiveChromeTab,
  PersistedNexoExtensionState,
  SavedTabSnapshot
} from '../types/extension'
import { createDefaultToolsLibrary, normalizeToolUrl, resolveAutoFavicon } from './toolsLibrary'
import { buildSnapshotsFromTabs } from './workspacesAndCollections'

const chromeGroupColorSchema = z.enum([
  'blue',
  'green',
  'purple',
  'orange',
  'red',
  'cyan',
  'pink',
  'grey',
  'yellow'
])

const savedTabSnapshotSchema = z.object({
  title: z.string().max(300).default(''),
  url: z.string().max(4096),
  favicon: z.string().max(4096).nullable().optional().default(null),
  groupName: z.string().max(80).nullable().optional().default(null),
  groupColor: chromeGroupColorSchema.nullable().optional().default(null)
})

const workspaceSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(40),
  color: accentColorSchema.catch('#2563eb'),
  savedTabs: z.array(savedTabSnapshotSchema).max(500).default([]),
  savedPinnedTabs: z.array(savedTabSnapshotSchema).max(200).optional().default([]),
  createdAt: z.number().finite().nonnegative().optional().default(0)
})

const hiddenCollectionSchema = z.object({
  id: z.string().min(1).max(128),
  workspaceId: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(60),
  color: chromeGroupColorSchema.catch('blue'),
  tabs: z.array(savedTabSnapshotSchema).max(500),
  hiddenAt: z.number().finite().nonnegative().optional().default(0)
})

const toolCategorySchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(60),
  color: accentColorSchema.catch('#2563eb'),
  order: z.number().int().min(0).optional().default(0),
  createdAt: z.number().finite().nonnegative().optional().default(0)
})

const toolItemSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(120),
  url: z.string().trim().min(1).max(4096),
  description: z.string().max(300).optional().default(''),
  categoryId: z.string().min(1).max(128),
  favicon: z.string().max(4096).nullable().optional().default(null),
  createdAt: z.number().finite().nonnegative().optional().default(0),
  updatedAt: z.number().finite().nonnegative().optional().default(0)
})

const activeSessionBackupSchema = z.object({
  workspaceId: z.string().min(1).max(128),
  workspaceName: z.string().trim().min(1).max(40),
  savedAt: z.number().finite().nonnegative(),
  activeTabUrl: z.string().max(4096).nullable().optional().default(null),
  pinnedTabs: z.array(savedTabSnapshotSchema).max(200).default([]),
  tabs: z.array(savedTabSnapshotSchema).max(500).default([])
})

const favoriteShortcutSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(60),
  url: z.string().trim().min(1).max(4096),
  favicon: z.string().max(4096).nullable().optional().default(null),
  color: accentColorSchema.optional(),
  workspaceId: z.string().min(1).max(128).optional()
})

export const nexoFullBackupSchema = z.object({
  format: z.literal('nexo-extension-backup'),
  version: z.literal(1),
  exportedAt: z.number().finite().nonnegative().optional(),
  activeWorkspaceId: z.string().min(1).max(128),
  workspaces: z.array(workspaceSchema).min(1).max(50),
  hiddenCollections: z.array(hiddenCollectionSchema).max(200).default([]),
  favorites: z.array(favoriteShortcutSchema).max(MAX_FAVORITE_SHORTCUTS_TOTAL).default([]),
  tools: z
    .object({
      categories: z.array(toolCategorySchema).max(100),
      items: z.array(toolItemSchema).max(2000)
    })
    .optional(),
  settings: z
    .object({
      theme: z.enum(['light', 'dark']).default('light'),
      autoSuspendMinutes: z.number().int().min(0).max(1440).default(0),
      autoRestoreSessionOnStartup: z.boolean().optional().default(true),
      keepSessionsAcrossRestart: z.boolean().optional().default(true)
    })
    .optional(),
  lastSessionBackup: activeSessionBackupSchema.nullable().optional()
})

function sanitizeSavedTabs(rawTabs: readonly SavedTabSnapshot[]): SavedTabSnapshot[] {
  const safe: SavedTabSnapshot[] = []
  for (const tab of rawTabs) {
    const trimmedUrl = tab.url.trim()
    if (trimmedUrl === '') {
      safe.push({
        title: tab.title.trim() || 'Nueva pestaña',
        url: '',
        favicon: null,
        groupName: tab.groupName ?? null,
        groupColor: (tab.groupColor as ChromeGroupColor | null) ?? null
      })
      continue
    }
    if (!isAllowedRemoteUrl(trimmedUrl)) {
      continue
    }
    safe.push({
      title: tab.title.trim() || trimmedUrl,
      url: trimmedUrl,
      favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null,
      groupName: tab.groupName ?? null,
      groupColor: (tab.groupColor as ChromeGroupColor | null) ?? null
    })
  }
  return safe
}

/**
 * Detecta URLs temporales de autorización OAuth/SSO (p. ej. login.microsoftonline.com/.../authorize
 * con state/nonce efímero) y, si incluyen un destino limpio en `scope` o `redirect_uri`,
 * resuelve la URL real de la aplicación para no reabrir pantallas caducadas de «Iniciar sesión».
 */
export function normalizeBackupTabUrl(rawUrl: string): string {
  if (!isAllowedRemoteUrl(rawUrl)) return rawUrl
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    const pathLower = parsed.pathname.toLowerCase()

    if (
      (host === 'login.microsoftonline.com' || host === 'login.live.com') &&
      (pathLower.includes('/oauth2/') || pathLower.includes('/authorize'))
    ) {
      const scope = parsed.searchParams.get('scope') ?? ''
      const redirectUri = parsed.searchParams.get('redirect_uri') ?? ''
      if (scope.includes('outlook.cloud.microsoft') || redirectUri.includes('outlook.cloud.microsoft')) {
        return 'https://outlook.cloud.microsoft/mail/'
      }
      if (scope.includes('outlook.office.com') || redirectUri.includes('outlook.office.com')) {
        return 'https://outlook.office.com/mail/'
      }
      if (scope.includes('outlook.live.com') || redirectUri.includes('outlook.live.com')) {
        return 'https://outlook.live.com/mail/'
      }
      if (scope.includes('teams.cloud.microsoft') || redirectUri.includes('teams.cloud.microsoft')) {
        return 'https://teams.cloud.microsoft/'
      }
      if (redirectUri && isAllowedRemoteUrl(redirectUri)) {
        const target = new URL(redirectUri)
        if (target.hostname.toLowerCase() !== host) {
          return `${target.origin}/`
        }
      }
    }
    return rawUrl
  } catch {
    return rawUrl
  }
}

/**
 * Crea un respaldo de la sesión activa (fijadas + normales + colecciones con nombre/color).
 * Devuelve null si no hay al menos una pestaña web http(s) real para evitar sobrescribir
 * una sesión anterior valiosa cuando Chrome arranca vacío con solo "Nueva pestaña".
 */
export function buildActiveSessionBackup(
  workspaceId: string,
  workspaceName: string,
  tabs: readonly LiveChromeTab[],
  groups: readonly LiveChromeGroup[],
  now = Date.now()
): ActiveSessionBackup | null {
  const pinnedTabs: SavedTabSnapshot[] = tabs
    .filter((tab) => tab.pinned && isAllowedRemoteUrl(tab.url))
    .map((tab) => {
      const normalizedUrl = normalizeBackupTabUrl(tab.url)
      return {
        title: tab.title || normalizedUrl,
        url: normalizedUrl,
        favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null,
        groupName: null,
        groupColor: null
      }
    })

  const normalAndGroupedTabs = buildSnapshotsFromTabs(tabs, groups).map((snap) => ({
    ...snap,
    url: snap.url ? normalizeBackupTabUrl(snap.url) : snap.url
  }))
  const hasAnyRealWebTab =
    pinnedTabs.length > 0 || normalAndGroupedTabs.some((t) => isAllowedRemoteUrl(t.url))

  if (!hasAnyRealWebTab) {
    return null
  }

  const activeTab = tabs.find((tab) => tab.active && isAllowedRemoteUrl(tab.url))

  return {
    workspaceId,
    workspaceName: workspaceName.trim() || 'General',
    savedAt: now,
    activeTabUrl: activeTab ? normalizeBackupTabUrl(activeTab.url) : null,
    pinnedTabs,
    tabs: normalAndGroupedTabs
  }
}

/**
 * Determina si conviene mostrar el aviso de recuperación de sesión:
 * true cuando la ventana actual de Chrome solo tiene pestañas nuevas/internas (0 URLs http(s))
 * pero existe un respaldo reciente con pestañas reales guardadas.
 */
export function hasRecoverableSessionMismatch(
  liveTabs: readonly LiveChromeTab[],
  backup: ActiveSessionBackup | null | undefined
): boolean {
  if (!backup) return false
  const backupRemoteCount =
    backup.pinnedTabs.filter((t) => isAllowedRemoteUrl(t.url)).length +
    backup.tabs.filter((t) => isAllowedRemoteUrl(t.url)).length
  if (backupRemoteCount === 0) return false

  const liveRemoteCount = liveTabs.filter((t) => isAllowedRemoteUrl(t.url)).length
  return liveRemoteCount === 0
}

export function countBackupTabs(backup: ActiveSessionBackup | null | undefined): number {
  if (!backup) return 0
  return backup.pinnedTabs.length + backup.tabs.length
}

/**
 * Exporta todo el estado de Nexo (espacios, colecciones ocultas, herramientas, ajustes
 * y la sesión abierta actual) en un único archivo JSON portable.
 */
export function exportFullExtensionBackupToJson(
  state: PersistedNexoExtensionState,
  liveTabs?: readonly LiveChromeTab[],
  liveGroups?: readonly LiveChromeGroup[]
): string {
  const activeWs =
    state.workspaces.find((ws) => ws.id === state.activeWorkspaceId) ?? state.workspaces[0]

  const liveBackup =
    liveTabs && liveGroups && activeWs
      ? buildActiveSessionBackup(activeWs.id, activeWs.name, liveTabs, liveGroups)
      : null

  const payload = {
    format: 'nexo-extension-backup' as const,
    version: 1 as const,
    exportedAt: Date.now(),
    activeWorkspaceId: state.activeWorkspaceId,
    workspaces: state.workspaces,
    hiddenCollections: state.hiddenCollections,
    favorites: state.favorites ?? [],
    tools: state.tools,
    settings: state.settings,
    lastSessionBackup: liveBackup ?? state.lastSessionBackup ?? null
  }

  return JSON.stringify(payload, null, 2)
}

export function importFullExtensionBackupFromJson(
  rawJson: string
):
  | {
      ok: true
      state: PersistedNexoExtensionState
      summary: {
        workspaces: number
        hiddenCollections: number
        tools: number
        sessionTabs: number
      }
    }
  | { ok: false; error: string } {
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawJson)
  } catch {
    return { ok: false, error: 'El archivo seleccionado no es un JSON válido.' }
  }

  const parsed = nexoFullBackupSchema.safeParse(parsedJson)
  if (!parsed.success) {
    return {
      ok: false,
      error: 'El archivo no coincide con el formato de respaldo completo de Nexo.'
    }
  }

  const data = parsed.data
  const safeWorkspaces: ExtensionWorkspaceRecord[] = data.workspaces.map((ws) => ({
    id: ws.id,
    name: ws.name,
    color: ws.color,
    savedTabs: sanitizeSavedTabs(ws.savedTabs),
    savedPinnedTabs: sanitizeSavedTabs(ws.savedPinnedTabs ?? []).filter((t) =>
      isAllowedRemoteUrl(t.url)
    ),
    createdAt: ws.createdAt || Date.now()
  }))

  const activeWorkspaceId = safeWorkspaces.some((ws) => ws.id === data.activeWorkspaceId)
    ? data.activeWorkspaceId
    : safeWorkspaces[0].id

  const validWsIds = new Set(safeWorkspaces.map((ws) => ws.id))
  const safeHiddenCollections: HiddenCollectionRecord[] = data.hiddenCollections
    .map((col) => ({
      id: col.id,
      workspaceId: validWsIds.has(col.workspaceId) ? col.workspaceId : activeWorkspaceId,
      name: col.name,
      color: col.color,
      tabs: sanitizeSavedTabs(col.tabs),
      hiddenAt: col.hiddenAt || Date.now()
    }))
    .filter((col) => col.tabs.length > 0)

  const defaultTools = createDefaultToolsLibrary()
  const safeCategories =
    data.tools && data.tools.categories.length > 0
      ? data.tools.categories.map((cat, index) => ({
          id: cat.id,
          name: cat.name,
          color: cat.color,
          order: index,
          createdAt: cat.createdAt || Date.now()
        }))
      : defaultTools.categories

  const validCatIds = new Set(safeCategories.map((c) => c.id))
  const fallbackCatId = safeCategories[0].id
  const seenToolUrls = new Set<string>()
  const safeToolsItems = (data.tools?.items ?? [])
    .map((item) => {
      const normalizedUrl = normalizeToolUrl(item.url)
      if (!normalizedUrl || seenToolUrls.has(normalizedUrl.toLowerCase())) {
        return null
      }
      seenToolUrls.add(normalizedUrl.toLowerCase())
      return {
        id: item.id,
        name: item.name,
        url: normalizedUrl,
        description: item.description,
        categoryId: validCatIds.has(item.categoryId) ? item.categoryId : fallbackCatId,
        favicon: resolveAutoFavicon(normalizedUrl, item.favicon),
        createdAt: item.createdAt || Date.now(),
        updatedAt: item.updatedAt || Date.now()
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  let safeSessionBackup: ActiveSessionBackup | null = null
  if (data.lastSessionBackup) {
    const pinnedTabs = sanitizeSavedTabs(data.lastSessionBackup.pinnedTabs).filter((t) =>
      isAllowedRemoteUrl(t.url)
    )
    const tabs = sanitizeSavedTabs(data.lastSessionBackup.tabs)
    if (pinnedTabs.length > 0 || tabs.length > 0) {
      const safeActiveUrl =
        data.lastSessionBackup.activeTabUrl && isAllowedRemoteUrl(data.lastSessionBackup.activeTabUrl)
          ? data.lastSessionBackup.activeTabUrl
          : null
      safeSessionBackup = {
        workspaceId: validWsIds.has(data.lastSessionBackup.workspaceId)
          ? data.lastSessionBackup.workspaceId
          : activeWorkspaceId,
        workspaceName: data.lastSessionBackup.workspaceName,
        savedAt: data.lastSessionBackup.savedAt,
        activeTabUrl: safeActiveUrl,
        pinnedTabs,
        tabs
      }
    }
  }

  const seenFavKeys = new Set<string>()
  const safeFavorites: FavoriteShortcut[] = (data.favorites ?? [])
    .map((fav): FavoriteShortcut | null => {
      const normalizedUrl = normalizeFavoriteUrl(fav.url)
      if (!normalizedUrl) return null
      const wsId =
        fav.workspaceId && validWsIds.has(fav.workspaceId)
          ? fav.workspaceId
          : validWsIds.has(DEFAULT_WORKSPACE_ID)
            ? DEFAULT_WORKSPACE_ID
            : activeWorkspaceId
      const key = `${wsId}::${normalizedUrl.toLowerCase()}`
      if (seenFavKeys.has(key)) return null
      seenFavKeys.add(key)
      return {
        id: fav.id,
        title: fav.title.trim().slice(0, 60),
        url: normalizedUrl,
        favicon: resolveFavoriteFavicon(normalizedUrl, fav.favicon),
        workspaceId: wsId,
        ...(fav.color ? { color: fav.color } : {})
      }
    })
    .filter((fav): fav is FavoriteShortcut => fav !== null)
    .slice(0, MAX_FAVORITE_SHORTCUTS_TOTAL)

  const state: PersistedNexoExtensionState = {
    version: 1,
    activeWorkspaceId,
    workspaces: safeWorkspaces,
    hiddenCollections: safeHiddenCollections,
    favorites: safeFavorites,
    tools: {
      categories: safeCategories,
      items: safeToolsItems
    },
    settings: {
      theme: data.settings?.theme ?? 'light',
      autoSuspendMinutes: data.settings?.autoSuspendMinutes ?? 0,
      autoRestoreSessionOnStartup: data.settings?.autoRestoreSessionOnStartup !== false,
      keepSessionsAcrossRestart: data.settings?.keepSessionsAcrossRestart !== false
    },
    lastSessionBackup: safeSessionBackup
  }

  return {
    ok: true,
    state,
    summary: {
      workspaces: safeWorkspaces.length,
      hiddenCollections: safeHiddenCollections.length,
      tools: safeToolsItems.length,
      sessionTabs: countBackupTabs(safeSessionBackup)
    }
  }
}
