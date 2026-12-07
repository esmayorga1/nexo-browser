import {
  DEFAULT_TOOL_CATEGORIES,
  GROUP_COLORS,
  MAX_TOOLS_PER_PROFILE,
  MAX_TOOL_CATEGORIES_PER_PROFILE
} from '@shared/constants'
import type { ToolCategory, ToolItem, ToolsLibraryState } from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import { toolsExportFileSchema } from '@shared/validation'

function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${rand}`
}

export function normalizeToolUrl(rawInput: string): string | null {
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

export function resolveAutoFavicon(
  normalizedUrl: string,
  explicitFavicon?: string | null
): string | null {
  if (explicitFavicon && isAllowedRemoteUrl(explicitFavicon)) {
    return explicitFavicon
  }
  try {
    const parsed = new URL(normalizedUrl)
    const originFavicon = `${parsed.origin}/favicon.ico`
    return isAllowedRemoteUrl(originFavicon) ? originFavicon : null
  } catch {
    return null
  }
}

export function createDefaultToolsLibrary(now = Date.now()): ToolsLibraryState {
  return {
    categories: DEFAULT_TOOL_CATEGORIES.map((preset, index) => ({
      id: preset.id,
      name: preset.name,
      color: preset.color,
      order: index,
      createdAt: now + index
    })),
    items: []
  }
}

export function addCategoryToLibrary(
  library: ToolsLibraryState,
  input: { name: string; color?: string }
): { ok: true; library: ToolsLibraryState; category: ToolCategory } | { ok: false; error: string } {
  if (library.categories.length >= MAX_TOOL_CATEGORIES_PER_PROFILE) {
    return {
      ok: false,
      error: `Has alcanzado el límite máximo de ${MAX_TOOL_CATEGORIES_PER_PROFILE} categorías.`
    }
  }
  const cleanName = input.name.trim()
  if (!cleanName) {
    return { ok: false, error: 'Escribe un nombre para la categoría.' }
  }
  const duplicate = library.categories.some(
    (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
  )
  if (duplicate) {
    return { ok: false, error: 'Ya existe una categoría con ese nombre.' }
  }
  const category: ToolCategory = {
    id: generateId('cat'),
    name: cleanName,
    color: input.color ?? GROUP_COLORS[library.categories.length % GROUP_COLORS.length],
    order: library.categories.length,
    createdAt: Date.now()
  }
  return {
    ok: true,
    category,
    library: {
      categories: [...library.categories, category],
      items: library.items
    }
  }
}

export function deleteCategoryFromLibrary(
  library: ToolsLibraryState,
  categoryId: string
): { ok: true; library: ToolsLibraryState } | { ok: false; error: string } {
  if (library.categories.length <= 1) {
    return { ok: false, error: 'Debe existir al menos una categoría en la biblioteca.' }
  }
  const exists = library.categories.some((c) => c.id === categoryId)
  if (!exists) {
    return { ok: false, error: 'No se encontró la categoría.' }
  }
  const remaining = library.categories
    .filter((c) => c.id !== categoryId)
    .map((c, idx) => ({ ...c, order: idx }))
  const fallbackCategoryId = remaining[0].id
  const updatedItems = library.items.map((item) =>
    item.categoryId === categoryId
      ? { ...item, categoryId: fallbackCategoryId, updatedAt: Date.now() }
      : item
  )
  return {
    ok: true,
    library: {
      categories: remaining,
      items: updatedItems
    }
  }
}

export function addToolToLibrary(
  library: ToolsLibraryState,
  input: {
    name: string
    url: string
    description?: string
    categoryId: string
    favicon?: string | null
  }
): { ok: true; library: ToolsLibraryState; tool: ToolItem } | { ok: false; error: string } {
  if (library.items.length >= MAX_TOOLS_PER_PROFILE) {
    return {
      ok: false,
      error: `Has alcanzado el límite máximo de ${MAX_TOOLS_PER_PROFILE} herramientas.`
    }
  }
  const cleanName = input.name.trim()
  if (!cleanName) {
    return { ok: false, error: 'Escribe un nombre para la herramienta.' }
  }
  const normalizedUrl = normalizeToolUrl(input.url)
  if (!normalizedUrl) {
    return { ok: false, error: 'Solo se permiten direcciones válidas http:// o https://.' }
  }
  const categoryExists = library.categories.some((c) => c.id === input.categoryId)
  const categoryId = categoryExists ? input.categoryId : library.categories[0]?.id
  if (!categoryId) {
    return { ok: false, error: 'Crea primero una categoría para guardar la herramienta.' }
  }
  const duplicate = library.items.some(
    (item) => item.url.toLowerCase() === normalizedUrl.toLowerCase()
  )
  if (duplicate) {
    return { ok: false, error: 'Esta URL ya está guardada en tu biblioteca de Herramientas.' }
  }

  const now = Date.now()
  const tool: ToolItem = {
    id: generateId('tool'),
    name: cleanName.slice(0, 120),
    url: normalizedUrl,
    description: (input.description ?? '').trim().slice(0, 300),
    categoryId,
    favicon: resolveAutoFavicon(normalizedUrl, input.favicon),
    createdAt: now,
    updatedAt: now
  }

  return {
    ok: true,
    tool,
    library: {
      categories: library.categories,
      items: [tool, ...library.items]
    }
  }
}

export function updateToolInLibrary(
  library: ToolsLibraryState,
  input: {
    toolId: string
    name?: string
    url?: string
    description?: string
    categoryId?: string
  }
): { ok: true; library: ToolsLibraryState } | { ok: false; error: string } {
  const existing = library.items.find((item) => item.id === input.toolId)
  if (!existing) {
    return { ok: false, error: 'No se encontró la herramienta.' }
  }

  let nextName = existing.name
  if (input.name !== undefined) {
    const trimmed = input.name.trim()
    if (!trimmed) return { ok: false, error: 'El nombre no puede estar vacío.' }
    nextName = trimmed.slice(0, 120)
  }

  let nextUrl = existing.url
  let nextFavicon = existing.favicon
  if (input.url !== undefined) {
    const normalized = normalizeToolUrl(input.url)
    if (!normalized) {
      return { ok: false, error: 'Solo se permiten direcciones válidas http:// o https://.' }
    }
    const duplicate = library.items.some(
      (item) => item.id !== existing.id && item.url.toLowerCase() === normalized.toLowerCase()
    )
    if (duplicate) {
      return { ok: false, error: 'Ya existe otra herramienta con esa dirección.' }
    }
    nextUrl = normalized
    if (nextUrl !== existing.url) {
      nextFavicon = resolveAutoFavicon(nextUrl, null)
    }
  }

  const nextCategoryId =
    input.categoryId && library.categories.some((c) => c.id === input.categoryId)
      ? input.categoryId
      : existing.categoryId

  const updated: ToolItem = {
    ...existing,
    name: nextName,
    url: nextUrl,
    favicon: nextFavicon,
    description:
      input.description !== undefined
        ? input.description.trim().slice(0, 300)
        : existing.description,
    categoryId: nextCategoryId,
    updatedAt: Date.now()
  }

  return {
    ok: true,
    library: {
      categories: library.categories,
      items: library.items.map((item) => (item.id === existing.id ? updated : item))
    }
  }
}

export function removeToolFromLibrary(
  library: ToolsLibraryState,
  toolId: string
): ToolsLibraryState {
  return {
    categories: library.categories,
    items: library.items.filter((item) => item.id !== toolId)
  }
}

export function reorderToolInLibrary(
  library: ToolsLibraryState,
  draggedToolId: string,
  targetToolId: string,
  position: 'before' | 'after'
): ToolsLibraryState {
  if (draggedToolId === targetToolId) return library
  const dragged = library.items.find((item) => item.id === draggedToolId)
  if (!dragged) return library
  const withoutDragged = library.items.filter((item) => item.id !== draggedToolId)
  const targetIdx = withoutDragged.findIndex((item) => item.id === targetToolId)
  if (targetIdx === -1) return library

  const insertAt = position === 'before' ? targetIdx : targetIdx + 1
  const nextItems = [...withoutDragged]
  nextItems.splice(insertAt, 0, dragged)
  return {
    categories: library.categories,
    items: nextItems
  }
}

export function reorderToolCategoryInLibrary(
  library: ToolsLibraryState,
  draggedCategoryId: string,
  targetCategoryId: string,
  position: 'before' | 'after'
): ToolsLibraryState {
  if (draggedCategoryId === targetCategoryId) return library
  const dragged = library.categories.find((cat) => cat.id === draggedCategoryId)
  if (!dragged) return library
  const withoutDragged = library.categories.filter((cat) => cat.id !== draggedCategoryId)
  const targetIdx = withoutDragged.findIndex((cat) => cat.id === targetCategoryId)
  if (targetIdx === -1) return library

  const insertAt = position === 'before' ? targetIdx : targetIdx + 1
  const reordered = [...withoutDragged]
  reordered.splice(insertAt, 0, dragged)
  return {
    categories: reordered.map((cat, idx) => ({ ...cat, order: idx })),
    items: library.items
  }
}

/**
 * Exporta la biblioteca en el formato portable oficial de Nexo (100% compatible
 * entre Nexo Desktop y la extensión Nexo para Chrome / Edge / Brave).
 */
export function exportToolsLibraryToJson(library: ToolsLibraryState): string {
  const categoryNameById = new Map(library.categories.map((c) => [c.id, c.name]))
  const payload = {
    format: 'nexo-tools-library' as const,
    version: 1 as const,
    exportedAt: Date.now(),
    categories: library.categories.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color
    })),
    items: library.items.map((item) => ({
      name: item.name,
      url: item.url,
      description: item.description,
      categoryId: item.categoryId,
      categoryName: categoryNameById.get(item.categoryId) ?? 'General',
      favicon: item.favicon
    }))
  }
  return JSON.stringify(payload, null, 2)
}

export function importToolsLibraryFromJson(
  library: ToolsLibraryState,
  rawJson: string
):
  | {
      ok: true
      library: ToolsLibraryState
      importedCategories: number
      importedItems: number
      skippedDuplicates: number
    }
  | { ok: false; error: string } {
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawJson)
  } catch {
    return { ok: false, error: 'El archivo seleccionado no contiene un JSON válido.' }
  }

  const parsed = toolsExportFileSchema.safeParse(parsedJson)
  if (!parsed.success) {
    return {
      ok: false,
      error: 'El archivo no coincide con el formato de biblioteca de Herramientas de Nexo.'
    }
  }

  const nextCategories = library.categories.map((c) => ({ ...c }))
  const nextItems = library.items.map((i) => ({ ...i }))
  const catIdByOriginalId = new Map<string, string>()
  const catIdByLowerName = new Map<string, string>(
    nextCategories.map((c) => [c.name.trim().toLowerCase(), c.id])
  )

  let importedCategories = 0
  for (const incomingCat of parsed.data.categories) {
    const key = incomingCat.name.trim().toLowerCase()
    const existingId = catIdByLowerName.get(key)
    if (existingId) {
      if (incomingCat.id) catIdByOriginalId.set(incomingCat.id, existingId)
      continue
    }
    if (nextCategories.length >= MAX_TOOL_CATEGORIES_PER_PROFILE) {
      continue
    }
    const created: ToolCategory = {
      id: generateId('cat'),
      name: incomingCat.name.trim(),
      color: incomingCat.color ?? GROUP_COLORS[nextCategories.length % GROUP_COLORS.length],
      order: nextCategories.length,
      createdAt: Date.now()
    }
    nextCategories.push(created)
    catIdByLowerName.set(key, created.id)
    if (incomingCat.id) catIdByOriginalId.set(incomingCat.id, created.id)
    importedCategories += 1
  }

  const existingUrls = new Set(nextItems.map((i) => i.url.toLowerCase()))
  const fallbackCategoryId = nextCategories[0]?.id ?? 'cat-productividad'
  let importedItems = 0
  let skippedDuplicates = 0

  for (const incomingItem of parsed.data.items) {
    const normalizedUrl = normalizeToolUrl(incomingItem.url)
    if (!normalizedUrl) {
      skippedDuplicates += 1
      continue
    }
    if (existingUrls.has(normalizedUrl.toLowerCase())) {
      skippedDuplicates += 1
      continue
    }
    if (nextItems.length >= MAX_TOOLS_PER_PROFILE) {
      break
    }

    let targetCategoryId = fallbackCategoryId
    if (incomingItem.categoryId && catIdByOriginalId.has(incomingItem.categoryId)) {
      targetCategoryId = catIdByOriginalId.get(incomingItem.categoryId)!
    } else if (incomingItem.categoryName) {
      const match = catIdByLowerName.get(incomingItem.categoryName.trim().toLowerCase())
      if (match) targetCategoryId = match
    }

    const now = Date.now()
    nextItems.push({
      id: generateId('tool'),
      name: incomingItem.name.trim().slice(0, 120),
      url: normalizedUrl,
      description: (incomingItem.description ?? '').trim().slice(0, 300),
      categoryId: targetCategoryId,
      favicon: resolveAutoFavicon(normalizedUrl, incomingItem.favicon ?? null),
      createdAt: now,
      updatedAt: now
    })
    existingUrls.add(normalizedUrl.toLowerCase())
    importedItems += 1
  }

  return {
    ok: true,
    library: {
      categories: nextCategories,
      items: nextItems
    },
    importedCategories,
    importedItems,
    skippedDuplicates
  }
}
