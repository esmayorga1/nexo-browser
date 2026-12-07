import type { LiveChromeTab } from '../types/extension'

const DEFAULT_MAX_MRU = 50

export function recordMruActivation(
  historyIds: readonly number[],
  tabId: number,
  maxEntries = DEFAULT_MAX_MRU
): number[] {
  const filtered = historyIds.filter((id) => id !== tabId)
  return [tabId, ...filtered].slice(0, maxEntries)
}

export function removeMruTab(historyIds: readonly number[], tabId: number): number[] {
  return historyIds.filter((id) => id !== tabId)
}

/**
 * Ordena las pestañas abiertas de la ventana por uso más reciente (MRU):
 * - Posición 0: pestaña activa actual.
 * - Posición 1: última pestaña usada inmediatamente antes (salto rápido tipo Alt+Tab).
 * - Resto: historial MRU registrado y, como respaldo, orden descendente por lastAccessed.
 */
export function orderTabsByMru(
  tabs: readonly LiveChromeTab[],
  historyIds: readonly number[]
): LiveChromeTab[] {
  if (tabs.length <= 1) {
    return [...tabs]
  }

  const byId = new Map(tabs.map((t) => [t.id, t]))
  const ordered: LiveChromeTab[] = []
  const seen = new Set<number>()

  const activeTab = tabs.find((t) => t.active)
  if (activeTab) {
    ordered.push(activeTab)
    seen.add(activeTab.id)
  }

  for (const id of historyIds) {
    if (seen.has(id)) continue
    const match = byId.get(id)
    if (match) {
      ordered.push(match)
      seen.add(id)
    }
  }

  const remaining = tabs
    .filter((t) => !seen.has(t.id))
    .sort((a, b) => b.lastAccessed - a.lastAccessed || a.index - b.index)

  for (const tab of remaining) {
    ordered.push(tab)
  }

  return ordered
}

export function getPreviousMruTabId(
  tabs: readonly LiveChromeTab[],
  historyIds: readonly number[]
): number | null {
  const ordered = orderTabsByMru(tabs, historyIds)
  return ordered.length >= 2 ? ordered[1].id : null
}
