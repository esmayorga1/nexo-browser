import { DEFAULT_WORKSPACE_ID } from './constants'
import { isAllowedRemoteUrl } from './url'

export interface FavoriteShortcut {
  id: string
  title: string
  url: string
  favicon: string | null
  color?: string
  workspaceId?: string
}

export const MAX_FAVORITE_SHORTCUTS = 12
export const MAX_FAVORITE_SHORTCUTS_TOTAL = 120

/**
 * Devuelve únicamente los favoritos pertenecientes al espacio de trabajo indicado.
 * Los favoritos antiguos sin workspaceId se asocian automáticamente al espacio por defecto (General).
 */
export function filterFavoritesForWorkspace(
  favorites: readonly FavoriteShortcut[],
  workspaceId: string,
  fallbackWorkspaceId: string = DEFAULT_WORKSPACE_ID
): FavoriteShortcut[] {
  return favorites.filter(
    (fav) => (fav.workspaceId ?? fallbackWorkspaceId) === workspaceId
  )
}

/**
 * Normaliza una URL introducida por el usuario para un acceso directo favorito.
 * Solo permite esquemas seguros http:// y https://.
 */
export function normalizeFavoriteUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  if (!isAllowedRemoteUrl(candidate)) return null
  try {
    return new URL(candidate).toString()
  } catch {
    return null
  }
}

export function resolveFavoriteFavicon(
  normalizedUrl: string,
  explicitFavicon?: string | null
): string | null {
  if (explicitFavicon && isAllowedRemoteUrl(explicitFavicon)) {
    return explicitFavicon
  }
  try {
    const parsed = new URL(normalizedUrl)
    const autoFavicon = `${parsed.origin}/favicon.ico`
    return isAllowedRemoteUrl(autoFavicon) ? autoFavicon : null
  } catch {
    return null
  }
}

export function extractFavoriteDisplayHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return rawUrl
  }
}

/**
 * Grupos de hosts equivalentes para servicios web que redirigen de dominio al abrirse
 * (p. ej. gmail.com -> mail.google.com, outlook.office.com -> outlook.cloud.microsoft).
 */
const EQUIVALENT_SERVICE_HOST_GROUPS: ReadonlyArray<readonly string[]> = [
  ['gmail.com', 'www.gmail.com', 'mail.google.com'],
  [
    'outlook.office.com',
    'outlook.office365.com',
    'outlook.cloud.microsoft',
    'outlook.live.com'
  ]
]

function areEquivalentServiceHosts(hostA: string, hostB: string): boolean {
  const a = hostA.toLowerCase()
  const b = hostB.toLowerCase()
  if (a === b) return true
  return EQUIVALENT_SERVICE_HOST_GROUPS.some((group) => group.includes(a) && group.includes(b))
}

/**
 * Determina si una pestaña abierta corresponde a un favorito estilo Arc.
 * Permite que un favorito como "https://mail.google.com/mail/u/0/" coincida con
 * "https://mail.google.com/mail/u/0/#inbox" o dominios alias del mismo servicio de correo.
 */
export function doesTabUrlMatchFavorite(tabUrl: string, favoriteUrl: string): boolean {
  if (!tabUrl || !favoriteUrl) return false
  try {
    const tabParsed = new URL(tabUrl)
    const favParsed = new URL(favoriteUrl)

    if (
      tabParsed.origin.toLowerCase() !== favParsed.origin.toLowerCase() &&
      !areEquivalentServiceHosts(tabParsed.hostname, favParsed.hostname)
    ) {
      return false
    }

    const favPath = favParsed.pathname.replace(/\/+$/, '')
    if (!favPath || favPath === '/') {
      return true
    }

    const tabPath = tabParsed.pathname.replace(/\/+$/, '')
    return (
      tabPath === favPath ||
      tabPath.startsWith(`${favPath}/`) ||
      areEquivalentServiceHosts(tabParsed.hostname, favParsed.hostname)
    )
  } catch {
    return false
  }
}

/**
 * Reordena la lista de favoritos estilo Arc moviendo draggedId antes o después de targetId.
 */
export function reorderFavoriteList(
  favorites: readonly FavoriteShortcut[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after'
): FavoriteShortcut[] {
  if (draggedId === targetId) return [...favorites]
  const dragged = favorites.find((item) => item.id === draggedId)
  if (!dragged) return [...favorites]
  const remaining = favorites.filter((item) => item.id !== draggedId)
  const targetIndex = remaining.findIndex((item) => item.id === targetId)
  if (targetIndex === -1) return [...favorites]

  const insertAt = position === 'before' ? targetIndex : targetIndex + 1
  const next = [...remaining]
  next.splice(insertAt, 0, dragged)
  return next
}

export interface FavoriteMatchableTab {
  id: string | number
  url: string
  pinned: boolean
  active?: boolean
  favoriteId?: string | null
}

/**
 * Asocia cada Favorito 3×3 con a lo sumo una pestaña viva:
 * 1) Primero respeta enlaces explícitos por tabId (o tab.favoriteId), de modo que una pestaña
 *    abierta desde una ficha 3×3 NUNCA se duplique ni aparezca abajo aunque redirija a otro dominio SSO.
 * 2) Como respaldo, busca por coincidencia de URL priorizando pestañas fijadas y activas.
 */
export function resolveFavoriteTabMatches<T extends FavoriteMatchableTab>(
  favorites: readonly FavoriteShortcut[],
  tabs: readonly T[],
  explicitTabIdByFavoriteId?: Readonly<Record<string, T['id']>>
): {
  tabByFavoriteId: Map<string, T>
  ownedTabIds: Set<T['id']>
} {
  const tabByFavoriteId = new Map<string, T>()
  const ownedTabIds = new Set<T['id']>()
  const tabById = new Map<T['id'], T>(tabs.map((tab) => [tab.id, tab]))

  // Paso 1: Enlaces explícitos (tab.favoriteId o mapa favId -> tabId)
  for (const fav of favorites) {
    const explicitId = explicitTabIdByFavoriteId?.[fav.id]
    const linkedByMap = explicitId !== undefined ? tabById.get(explicitId) : undefined
    const linkedByProp = tabs.find((tab) => tab.favoriteId === fav.id)
    const chosen = linkedByMap ?? linkedByProp
    if (chosen && !ownedTabIds.has(chosen.id)) {
      tabByFavoriteId.set(fav.id, chosen)
      ownedTabIds.add(chosen.id)
    }
  }

  // Paso 2: Respaldo por coincidencia de URL para favoritos sin enlace explícito todavía
  for (const fav of favorites) {
    if (tabByFavoriteId.has(fav.id)) continue
    const candidates = tabs.filter(
      (tab) => !ownedTabIds.has(tab.id) && doesTabUrlMatchFavorite(tab.url, fav.url)
    )
    if (candidates.length === 0) continue

    const chosen =
      candidates.find((t) => t.pinned && t.active) ??
      candidates.find((t) => t.pinned) ??
      candidates.find((t) => t.active) ??
      candidates[0]

    tabByFavoriteId.set(fav.id, chosen)
    ownedTabIds.add(chosen.id)
  }

  return { tabByFavoriteId, ownedTabIds }
}
