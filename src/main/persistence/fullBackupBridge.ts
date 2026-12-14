import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  DEFAULT_AUTO_SUSPEND_MINUTES,
  DEFAULT_WORKSPACE_COLOR,
  DEFAULT_WORKSPACE_ICON,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  INTERNAL_NEWTAB_URL
} from '@shared/constants'
import {
  MAX_FAVORITE_SHORTCUTS_TOTAL,
  normalizeFavoriteUrl,
  resolveFavoriteFavicon,
  type FavoriteShortcut
} from '@shared/favorites'
import type { ThemeMode, ToolsLibraryState } from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import { accentColorSchema } from '@shared/validation'
import type {
  PersistedProfileSession,
  PersistedTabGroupRecord,
  PersistedTabRecord,
  PersistedWorkspaceRecord
} from './StoragePort'

export type PortableChromeGroupColor =
  | 'blue'
  | 'green'
  | 'purple'
  | 'orange'
  | 'red'
  | 'cyan'
  | 'pink'
  | 'grey'
  | 'yellow'

const CHROME_COLOR_TO_HEX: Record<PortableChromeGroupColor, string> = {
  blue: '#2563eb',
  green: '#059669',
  purple: '#7c3aed',
  orange: '#d97706',
  red: '#dc2626',
  cyan: '#0891b2',
  pink: '#db2777',
  grey: '#64748b',
  yellow: '#d97706'
}

const HEX_TO_CHROME_COLOR: Record<string, PortableChromeGroupColor> = {
  '#2563eb': 'blue',
  '#059669': 'green',
  '#7c3aed': 'purple',
  '#d97706': 'orange',
  '#dc2626': 'red',
  '#0891b2': 'cyan',
  '#db2777': 'pink',
  '#64748b': 'grey'
}

function hexToChromeColor(hex: string): PortableChromeGroupColor {
  return HEX_TO_CHROME_COLOR[hex.trim().toLowerCase()] ?? 'blue'
}

function chromeColorToHex(color: PortableChromeGroupColor | null | undefined): string {
  if (!color) return '#2563eb'
  return CHROME_COLOR_TO_HEX[color] ?? '#2563eb'
}

const chromeColorSchema = z.enum([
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

const portableTabSnapshotSchema = z.object({
  title: z.string().max(300).default(''),
  url: z.string().max(4096),
  favicon: z.string().max(4096).nullable().optional().default(null),
  groupName: z.string().max(80).nullable().optional().default(null),
  groupColor: chromeColorSchema.nullable().optional().default(null)
})

const portableBackupSchema = z.object({
  format: z.literal('nexo-extension-backup'),
  version: z.literal(1),
  exportedAt: z.number().finite().nonnegative().optional(),
  activeWorkspaceId: z.string().min(1).max(128),
  workspaces: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        name: z.string().trim().min(1).max(40),
        color: accentColorSchema.catch(DEFAULT_WORKSPACE_COLOR),
        savedTabs: z.array(portableTabSnapshotSchema).max(500).default([]),
        createdAt: z.number().finite().nonnegative().optional().default(0)
      })
    )
    .min(1)
    .max(50),
  hiddenCollections: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        workspaceId: z.string().min(1).max(128),
        name: z.string().trim().min(1).max(60),
        color: chromeColorSchema.catch('blue'),
        tabs: z.array(portableTabSnapshotSchema).max(500),
        hiddenAt: z.number().finite().nonnegative().optional().default(0)
      })
    )
    .max(200)
    .default([]),
  favorites: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        title: z.string().trim().min(1).max(60),
        url: z.string().trim().min(1).max(4096),
        favicon: z.string().max(4096).nullable().optional().default(null),
        color: accentColorSchema.optional(),
        workspaceId: z.string().min(1).max(128).optional()
      })
    )
    .max(MAX_FAVORITE_SHORTCUTS_TOTAL)
    .default([]),
  tools: z
    .object({
      categories: z.array(
        z.object({
          id: z.string().min(1).max(128).optional(),
          name: z.string().trim().min(1).max(60),
          color: accentColorSchema.optional()
        })
      ),
      items: z.array(
        z.object({
          name: z.string().trim().min(1).max(120),
          url: z.string().trim().min(1).max(4096),
          description: z.string().max(300).optional().default(''),
          categoryId: z.string().min(1).max(128).optional(),
          categoryName: z.string().trim().min(1).max(60).optional(),
          favicon: z.string().max(4096).nullable().optional().default(null)
        })
      )
    })
    .optional(),
  settings: z
    .object({
      theme: z.enum(['light', 'dark']).default('light'),
      autoSuspendMinutes: z.number().int().min(0).max(1440).default(DEFAULT_AUTO_SUSPEND_MINUTES)
    })
    .optional(),
  lastSessionBackup: z
    .object({
      workspaceId: z.string().min(1).max(128),
      workspaceName: z.string().trim().min(1).max(40),
      savedAt: z.number().finite().nonnegative(),
      pinnedTabs: z.array(portableTabSnapshotSchema).max(200).default([]),
      tabs: z.array(portableTabSnapshotSchema).max(500).default([])
    })
    .nullable()
    .optional()
})

export interface PortableNexoBackupPayload {
  format: 'nexo-extension-backup'
  version: 1
  exportedAt: number
  activeWorkspaceId: string
  workspaces: {
    id: string
    name: string
    color: string
    savedTabs: {
      title: string
      url: string
      favicon: string | null
      groupName: string | null
      groupColor: PortableChromeGroupColor | null
    }[]
    createdAt: number
  }[]
  hiddenCollections: {
    id: string
    workspaceId: string
    name: string
    color: PortableChromeGroupColor
    tabs: {
      title: string
      url: string
      favicon: string | null
    }[]
    hiddenAt: number
  }[]
  favorites: FavoriteShortcut[]
  tools: ToolsLibraryState
  settings: {
    theme: ThemeMode
    autoSuspendMinutes: number
  }
  lastSessionBackup: {
    workspaceId: string
    workspaceName: string
    savedAt: number
    pinnedTabs: {
      title: string
      url: string
      favicon: string | null
      groupName: null
      groupColor: null
    }[]
    tabs: {
      title: string
      url: string
      favicon: string | null
      groupName: string | null
      groupColor: PortableChromeGroupColor | null
    }[]
  } | null
}

/**
 * Convierte el perfil activo de Nexo Desktop al formato portable único
 * compatible 100 % con la extensión Nexo para Chrome / Edge / Brave.
 */
export function exportDesktopProfileToPortableBackup(
  session: PersistedProfileSession | null,
  tools: ToolsLibraryState,
  settings: { theme: ThemeMode; autoSuspendMinutes: number },
  now = Date.now(),
  favorites: readonly FavoriteShortcut[] = []
): PortableNexoBackupPayload {
  const activeWorkspaceId = session?.activeWorkspaceId || DEFAULT_WORKSPACE_ID
  const sourceWorkspaces =
    session && session.workspaces.length > 0
      ? session.workspaces
      : [
          {
            id: DEFAULT_WORKSPACE_ID,
            name: DEFAULT_WORKSPACE_NAME,
            color: DEFAULT_WORKSPACE_COLOR,
            icon: DEFAULT_WORKSPACE_ICON,
            activeTabId: null,
            createdAt: now
          }
        ]

  const groupsById = new Map((session?.groups ?? []).map((g) => [g.id, g]))
  const hiddenGroupIds = new Set(
    (session?.groups ?? []).filter((g) => Boolean(g.isHidden)).map((g) => g.id)
  )

  const hiddenCollections = (session?.groups ?? [])
    .filter((g) => Boolean(g.isHidden))
    .map((group) => {
      const groupTabs = (session?.tabs ?? [])
        .filter((tab) => !tab.isPinned && tab.groupId === group.id)
        .sort((a, b) => a.order - b.order)
        .map((tab) => ({
          title: tab.title || 'Nueva pestaña',
          url: isAllowedRemoteUrl(tab.url) ? tab.url : '',
          favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null
        }))
      return {
        id: group.id,
        workspaceId: group.workspaceId,
        name: group.name,
        color: hexToChromeColor(group.color),
        tabs: groupTabs,
        hiddenAt: now
      }
    })
    .filter((col) => col.tabs.length > 0)

  const activeWorkspace =
    sourceWorkspaces.find((ws) => ws.id === activeWorkspaceId) ?? sourceWorkspaces[0]

  const activeWsTabs = (session?.tabs ?? [])
    .filter(
      (tab) =>
        tab.workspaceId === activeWorkspace.id &&
        (tab.isPinned || tab.groupId === null || !hiddenGroupIds.has(tab.groupId))
    )
    .sort((a, b) => a.order - b.order)

  const activePinned = activeWsTabs
    .filter((tab) => tab.isPinned && isAllowedRemoteUrl(tab.url))
    .map((tab) => ({
      title: tab.title || tab.url,
      url: tab.url,
      favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null,
      groupName: null,
      groupColor: null
    }))

  const activeNormal = activeWsTabs
    .filter((tab) => !tab.isPinned)
    .map((tab) => {
      const group = tab.groupId ? groupsById.get(tab.groupId) : undefined
      return {
        title: tab.title || 'Nueva pestaña',
        url: isAllowedRemoteUrl(tab.url) ? tab.url : '',
        favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null,
        groupName: group ? group.name : null,
        groupColor: group ? hexToChromeColor(group.color) : null
      }
    })

  const workspaces = sourceWorkspaces.map((ws) => {
    if (ws.id === activeWorkspace.id) {
      return {
        id: ws.id,
        name: ws.name,
        color: ws.color,
        savedTabs: [],
        createdAt: ws.createdAt
      }
    }
    const wsTabs = (session?.tabs ?? [])
      .filter(
        (tab) =>
          tab.workspaceId === ws.id &&
          !tab.isPinned &&
          (tab.groupId === null || !hiddenGroupIds.has(tab.groupId))
      )
      .sort((a, b) => a.order - b.order)
      .map((tab) => {
        const group = tab.groupId ? groupsById.get(tab.groupId) : undefined
        return {
          title: tab.title || 'Nueva pestaña',
          url: isAllowedRemoteUrl(tab.url) ? tab.url : '',
          favicon: tab.favicon && isAllowedRemoteUrl(tab.favicon) ? tab.favicon : null,
          groupName: group ? group.name : null,
          groupColor: group ? hexToChromeColor(group.color) : null
        }
      })

    return {
      id: ws.id,
      name: ws.name,
      color: ws.color,
      savedTabs: wsTabs,
      createdAt: ws.createdAt
    }
  })

  const hasActiveTabs = activePinned.length > 0 || activeNormal.some((t) => isAllowedRemoteUrl(t.url))

  return {
    format: 'nexo-extension-backup',
    version: 1,
    exportedAt: now,
    activeWorkspaceId: activeWorkspace.id,
    workspaces,
    hiddenCollections,
    favorites: favorites.slice(0, MAX_FAVORITE_SHORTCUTS_TOTAL).map((fav) => ({ ...fav })),
    tools,
    settings,
    lastSessionBackup: hasActiveTabs
      ? {
          workspaceId: activeWorkspace.id,
          workspaceName: activeWorkspace.name,
          savedAt: now,
          pinnedTabs: activePinned,
          tabs: activeNormal
        }
      : null
  }
}

export interface DesktopImportedBackup {
  session: PersistedProfileSession
  favorites: FavoriteShortcut[]
  toolsImportPayload: {
    format: 'nexo-tools-library'
    version: 1
    categories: { id?: string; name: string; color?: string }[]
    items: {
      name: string
      url: string
      description: string
      categoryId?: string
      categoryName?: string
      favicon?: string | null
    }[]
  } | null
  settings: {
    theme: ThemeMode
    autoSuspendMinutes: number
  }
  summary: {
    workspacesCount: number
    groupsCount: number
    tabsCount: number
  }
}

/**
 * Importa un respaldo completo JSON (generado por la extensión Nexo en Chrome/Edge/Brave
 * o por otra instalación de Nexo Desktop) al formato nativo PersistedProfileSession.
 */
export function importPortableBackupToDesktopProfile(
  rawJson: string
): { ok: true; data: DesktopImportedBackup } | { ok: false; error: string } {
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawJson)
  } catch {
    return { ok: false, error: 'El archivo seleccionado no contiene un JSON válido.' }
  }

  const parsed = portableBackupSchema.safeParse(parsedJson)
  if (!parsed.success) {
    return {
      ok: false,
      error: 'El archivo no coincide con el formato de respaldo completo de Nexo.'
    }
  }

  const payload = parsed.data
  const now = Date.now()

  const workspaces: PersistedWorkspaceRecord[] = payload.workspaces.map((ws) => ({
    id: ws.id,
    name: ws.name,
    color: ws.color,
    icon: DEFAULT_WORKSPACE_ICON,
    activeTabId: null,
    createdAt: ws.createdAt || now
  }))

  const activeWorkspaceId = workspaces.some((ws) => ws.id === payload.activeWorkspaceId)
    ? payload.activeWorkspaceId
    : workspaces[0].id
  const validWsIds = new Set(workspaces.map((ws) => ws.id))

  const groups: PersistedTabGroupRecord[] = []
  const tabs: PersistedTabRecord[] = []
  const groupKeyToId = new Map<string, string>()

  const getOrCreateVisibleGroup = (
    workspaceId: string,
    name: string,
    color: PortableChromeGroupColor | null | undefined
  ): string => {
    const cleanName = name.trim() || 'Colección'
    const key = `${workspaceId}::${cleanName.toLowerCase()}`
    const existing = groupKeyToId.get(key)
    if (existing) return existing

    const id = `grp-${randomUUID().slice(0, 8)}`
    const wsGroupCount = groups.filter((g) => g.workspaceId === workspaceId).length
    groups.push({
      id,
      workspaceId,
      name: cleanName,
      color: chromeColorToHex(color),
      isCollapsed: false,
      isHidden: false,
      order: wsGroupCount,
      createdAt: now
    })
    groupKeyToId.set(key, id)
    return id
  }

  const appendTabsToWorkspace = (
    workspaceId: string,
    snapshots: readonly z.infer<typeof portableTabSnapshotSchema>[],
    isPinned: boolean
  ): void => {
    for (const snap of snapshots) {
      const trimmedUrl = snap.url.trim()
      const safeUrl =
        trimmedUrl === ''
          ? INTERNAL_NEWTAB_URL
          : isAllowedRemoteUrl(trimmedUrl)
            ? trimmedUrl
            : null
      if (!safeUrl) continue

      const groupId =
        !isPinned && snap.groupName
          ? getOrCreateVisibleGroup(workspaceId, snap.groupName, snap.groupColor)
          : null

      const wsTabCount = tabs.filter((t) => t.workspaceId === workspaceId).length
      tabs.push({
        id: randomUUID(),
        workspaceId,
        groupId,
        title: snap.title.trim() || (safeUrl === INTERNAL_NEWTAB_URL ? 'Nueva pestaña' : safeUrl),
        url: safeUrl,
        favicon: snap.favicon && isAllowedRemoteUrl(snap.favicon) ? snap.favicon : null,
        isPinned,
        order: wsTabCount,
        createdAt: now
      })
    }
  }

  // 1. Restaurar sesión activa respaldada (fijadas + normales + colecciones visibles)
  if (payload.lastSessionBackup) {
    const targetWsId = validWsIds.has(payload.lastSessionBackup.workspaceId)
      ? payload.lastSessionBackup.workspaceId
      : activeWorkspaceId
    appendTabsToWorkspace(targetWsId, payload.lastSessionBackup.pinnedTabs, true)
    appendTabsToWorkspace(targetWsId, payload.lastSessionBackup.tabs, false)
  }

  // 2. Restaurar pestañas guardadas de los demás espacios
  for (const ws of payload.workspaces) {
    if (ws.savedTabs.length > 0) {
      appendTabsToWorkspace(ws.id, ws.savedTabs, false)
    }
  }

  // 3. Restaurar colecciones ocultas con isHidden: true
  for (const col of payload.hiddenCollections) {
    const targetWsId = validWsIds.has(col.workspaceId) ? col.workspaceId : activeWorkspaceId
    const safeTabs = col.tabs
      .map((snap) => {
        const trimmedUrl = snap.url.trim()
        const safeUrl =
          trimmedUrl === ''
            ? INTERNAL_NEWTAB_URL
            : isAllowedRemoteUrl(trimmedUrl)
              ? trimmedUrl
              : null
        return safeUrl ? { snap, safeUrl } : null
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

    if (safeTabs.length === 0) continue

    const groupId = `grp-${randomUUID().slice(0, 8)}`
    const wsGroupCount = groups.filter((g) => g.workspaceId === targetWsId).length
    groups.push({
      id: groupId,
      workspaceId: targetWsId,
      name: col.name,
      color: chromeColorToHex(col.color),
      isCollapsed: true,
      isHidden: true,
      order: wsGroupCount,
      createdAt: col.hiddenAt || now
    })

    for (const { snap, safeUrl } of safeTabs) {
      const wsTabCount = tabs.filter((t) => t.workspaceId === targetWsId).length
      tabs.push({
        id: randomUUID(),
        workspaceId: targetWsId,
        groupId,
        title: snap.title.trim() || (safeUrl === INTERNAL_NEWTAB_URL ? 'Nueva pestaña' : safeUrl),
        url: safeUrl,
        favicon: snap.favicon && isAllowedRemoteUrl(snap.favicon) ? snap.favicon : null,
        isPinned: false,
        order: wsTabCount,
        createdAt: now
      })
    }
  }

  const toolsImportPayload = payload.tools
    ? {
        format: 'nexo-tools-library' as const,
        version: 1 as const,
        categories: payload.tools.categories,
        items: payload.tools.items
      }
    : null

  const seenFavKeys = new Set<string>()
  const favorites: FavoriteShortcut[] = (payload.favorites ?? [])
    .map((fav): FavoriteShortcut | null => {
      const normalized = normalizeFavoriteUrl(fav.url)
      if (!normalized) return null
      const wsId =
        fav.workspaceId && validWsIds.has(fav.workspaceId)
          ? fav.workspaceId
          : validWsIds.has(DEFAULT_WORKSPACE_ID)
            ? DEFAULT_WORKSPACE_ID
            : activeWorkspaceId
      const key = `${wsId}::${normalized.toLowerCase()}`
      if (seenFavKeys.has(key)) return null
      seenFavKeys.add(key)
      return {
        id: fav.id,
        title: fav.title.trim().slice(0, 60),
        url: normalized,
        favicon: resolveFavoriteFavicon(normalized, fav.favicon),
        workspaceId: wsId,
        ...(fav.color ? { color: fav.color } : {})
      }
    })
    .filter((fav): fav is FavoriteShortcut => fav !== null)
    .slice(0, MAX_FAVORITE_SHORTCUTS_TOTAL)

  return {
    ok: true,
    data: {
      session: {
        activeWorkspaceId,
        workspaces,
        groups,
        tabs
      },
      favorites,
      toolsImportPayload,
      settings: {
        theme: payload.settings?.theme ?? 'light',
        autoSuspendMinutes:
          payload.settings?.autoSuspendMinutes ?? DEFAULT_AUTO_SUSPEND_MINUTES
      },
      summary: {
        workspacesCount: workspaces.length,
        groupsCount: groups.length,
        tabsCount: tabs.length
      }
    }
  }
}
