export interface PaletteSearchItem {
  id: string
  category: 'tab' | 'group' | 'workspace' | 'bookmark' | 'tool' | 'history' | 'action'
  title: string
  subtitle?: string
  keywords?: string
  badge?: string
  accentColor?: string
  favicon?: string | null
  shortcut?: string
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function hasWholeWord(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false
  return haystack.split(/[^a-z0-9]+/).includes(needle)
}

function scoreItem(item: PaletteSearchItem, normalizedQuery: string): number {
  if (!normalizedQuery) return 1

  const title = normalizeText(item.title)
  const subtitle = normalizeText(item.subtitle ?? '')
  const keywords = normalizeText(item.keywords ?? '')

  if (title === normalizedQuery) return 100
  if (title.startsWith(normalizedQuery)) return 90
  if (hasWholeWord(title, normalizedQuery)) return 82
  if (hasWholeWord(keywords, normalizedQuery)) return 75
  if (title.includes(normalizedQuery)) return 65
  if (subtitle.includes(normalizedQuery)) return 50
  if (keywords.includes(normalizedQuery)) return 40

  const words = normalizedQuery.split(/\s+/).filter(Boolean)
  if (words.length > 1) {
    const combined = `${title} ${subtitle} ${keywords}`
    if (words.every((word) => combined.includes(word))) {
      return 45
    }
  }

  return 0
}

/**
 * Filtra y ordena elementos de la paleta de comandos (Ctrl+K) priorizando coincidencias
 * por prefijo y título, respetando el orden natural cuando la consulta está vacía.
 */
export function filterPaletteItems<T extends PaletteSearchItem>(
  items: readonly T[],
  rawQuery: string,
  limit = 30
): T[] {
  const normalizedQuery = normalizeText(rawQuery)
  if (!normalizedQuery) {
    return items.slice(0, limit)
  }

  const scored: { item: T; score: number; index: number }[] = []
  items.forEach((item, index) => {
    const score = scoreItem(item, normalizedQuery)
    if (score > 0) {
      scored.push({ item, score, index })
    }
  })

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index))
  return scored.slice(0, limit).map((entry) => entry.item)
}
