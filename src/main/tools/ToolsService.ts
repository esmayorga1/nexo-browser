import { randomUUID } from 'node:crypto'
import {
  DEFAULT_TOOL_CATEGORIES,
  GROUP_COLORS,
  MAX_TOOLS_PER_PROFILE,
  MAX_TOOL_CATEGORIES_PER_PROFILE
} from '@shared/constants'
import type {
  AddToolPayload,
  CreateToolCategoryPayload,
  ReorderToolCategoryPayload,
  ReorderToolPayload,
  ToolActionResult,
  ToolCategory,
  ToolCategoryActionResult,
  ToolItem,
  ToolsImportResult,
  ToolsLibraryState,
  UpdateToolCategoryPayload,
  UpdateToolPayload
} from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import { toolsExportFileSchema } from '@shared/validation'
import type { ProfileStoragePort } from '../persistence/StoragePort'

function normalizeToolUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    return null
  }
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  if (!isAllowedRemoteUrl(candidate)) {
    return null
  }
  try {
    return new URL(candidate).toString()
  } catch {
    return null
  }
}

function resolveAutoFavicon(normalizedUrl: string, explicitFavicon?: string | null): string | null {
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

function createDefaultCategories(baseTimestamp = Date.now()): ToolCategory[] {
  return DEFAULT_TOOL_CATEGORIES.map((preset, index) => ({
    id: preset.id,
    name: preset.name,
    color: preset.color,
    order: index,
    createdAt: baseTimestamp + index
  }))
}

/**
 * Gestiona la biblioteca personal de herramientas web y sus categorías por perfil.
 * Almacena únicamente referencias a URLs (sin cargar páginas en segundo plano)
 * y no depende de Electron para mantenerse 100% testeable en pruebas unitarias.
 */
export class ToolsService {
  private readonly librariesByProfile = new Map<string, ToolsLibraryState>()
  private readonly loadedProfiles = new Set<string>()

  constructor(private readonly storage: ProfileStoragePort) {}

  public async ensureLoaded(profileId: string): Promise<void> {
    if (this.loadedProfiles.has(profileId)) {
      return
    }
    const stored = await this.storage.loadProfileTools(profileId)
    if (stored && stored.categories.length > 0) {
      this.librariesByProfile.set(profileId, {
        categories: stored.categories
          .map((cat) => ({ ...cat }))
          .sort((a, b) => a.order - b.order),
        items: stored.items.map((item) => ({ ...item }))
      })
    } else {
      this.librariesByProfile.set(profileId, {
        categories: createDefaultCategories(),
        items: []
      })
    }
    this.loadedProfiles.add(profileId)
  }

  public getLibrary(profileId: string): ToolsLibraryState {
    const library = this.librariesByProfile.get(profileId)
    if (!library) {
      return {
        categories: createDefaultCategories(0),
        items: []
      }
    }
    return {
      categories: library.categories.map((cat) => ({ ...cat })),
      items: library.items.map((item) => ({ ...item }))
    }
  }

  public async createCategory(
    profileId: string,
    payload: CreateToolCategoryPayload
  ): Promise<ToolCategoryActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)

    if (library.categories.length >= MAX_TOOL_CATEGORIES_PER_PROFILE) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_TOOL_CATEGORIES_PER_PROFILE} categorías.`
      }
    }

    const cleanName = payload.name.trim()
    if (!cleanName) {
      return { ok: false, error: 'Escribe un nombre para la categoría.' }
    }

    const duplicate = library.categories.some(
      (cat) => cat.name.trim().toLowerCase() === cleanName.toLowerCase()
    )
    if (duplicate) {
      return { ok: false, error: 'Ya existe una categoría con ese nombre.' }
    }

    const category: ToolCategory = {
      id: this.generateUniqueId('cat', library.categories),
      name: cleanName,
      color: payload.color ?? GROUP_COLORS[library.categories.length % GROUP_COLORS.length],
      order: library.categories.length,
      createdAt: Date.now()
    }

    library.categories.push(category)
    await this.persist(profileId, library)

    return { ok: true, category: { ...category } }
  }

  public async updateCategory(
    profileId: string,
    payload: UpdateToolCategoryPayload
  ): Promise<ToolCategoryActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)
    const target = library.categories.find((cat) => cat.id === payload.categoryId)
    if (!target) {
      return { ok: false, error: 'No se encontró la categoría especificada.' }
    }

    if (payload.name !== undefined) {
      const cleanName = payload.name.trim()
      if (!cleanName) {
        return { ok: false, error: 'El nombre de la categoría no puede estar vacío.' }
      }
      const duplicate = library.categories.some(
        (cat) =>
          cat.id !== target.id && cat.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
      if (duplicate) {
        return { ok: false, error: 'Ya existe otra categoría con ese nombre.' }
      }
      target.name = cleanName
    }

    if (payload.color !== undefined) {
      target.color = payload.color
    }

    await this.persist(profileId, library)
    return { ok: true, category: { ...target } }
  }

  public async deleteCategory(
    profileId: string,
    categoryId: string
  ): Promise<ToolCategoryActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)

    if (library.categories.length <= 1) {
      return {
        ok: false,
        error: 'Debe existir al menos una categoría en tu biblioteca de herramientas.'
      }
    }

    const idx = library.categories.findIndex((cat) => cat.id === categoryId)
    if (idx === -1) {
      return { ok: false, error: 'No se encontró la categoría especificada.' }
    }

    const [removed] = library.categories.splice(idx, 1)
    library.categories.forEach((cat, order) => {
      cat.order = order
    })

    // Reasignar cualquier herramienta de la categoría eliminada a la primera categoría disponible
    const fallbackCategoryId = library.categories[0].id
    for (const item of library.items) {
      if (item.categoryId === removed.id) {
        item.categoryId = fallbackCategoryId
        item.updatedAt = Date.now()
      }
    }

    await this.persist(profileId, library)
    return { ok: true, category: { ...removed } }
  }

  public async reorderCategory(
    profileId: string,
    payload: ReorderToolCategoryPayload
  ): Promise<ToolCategoryActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)

    if (payload.draggedCategoryId === payload.targetCategoryId) {
      const same = library.categories.find((cat) => cat.id === payload.draggedCategoryId)
      return same
        ? { ok: true, category: { ...same } }
        : { ok: false, error: 'No se encontró la categoría especificada.' }
    }

    const draggedIdx = library.categories.findIndex((cat) => cat.id === payload.draggedCategoryId)
    if (draggedIdx === -1) {
      return { ok: false, error: 'No se encontró la categoría a mover.' }
    }

    const [dragged] = library.categories.splice(draggedIdx, 1)
    const targetIdx = library.categories.findIndex((cat) => cat.id === payload.targetCategoryId)
    if (targetIdx === -1) {
      library.categories.splice(draggedIdx, 0, dragged)
      return { ok: false, error: 'No se encontró la categoría de destino.' }
    }

    const insertAt = payload.position === 'before' ? targetIdx : targetIdx + 1
    library.categories.splice(insertAt, 0, dragged)
    library.categories.forEach((cat, order) => {
      cat.order = order
    })

    await this.persist(profileId, library)
    return { ok: true, category: { ...dragged } }
  }

  public async addTool(profileId: string, payload: AddToolPayload): Promise<ToolActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)

    if (library.items.length >= MAX_TOOLS_PER_PROFILE) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_TOOLS_PER_PROFILE} herramientas en este perfil.`
      }
    }

    const normalizedUrl = normalizeToolUrl(payload.url)
    if (!normalizedUrl) {
      return {
        ok: false,
        error: 'Solo se permiten herramientas con direcciones http:// o https:// válidas.'
      }
    }

    const cleanName = payload.name.trim()
    if (!cleanName) {
      return { ok: false, error: 'El nombre de la herramienta no puede estar vacío.' }
    }

    const categoryExists = library.categories.some((cat) => cat.id === payload.categoryId)
    if (!categoryExists) {
      return { ok: false, error: 'La categoría seleccionada no existe.' }
    }

    const duplicateUrl = library.items.some((item) => item.url === normalizedUrl)
    if (duplicateUrl) {
      return {
        ok: false,
        error: 'Esta herramienta ya está guardada en tu biblioteca.'
      }
    }

    const now = Date.now()
    const tool: ToolItem = {
      id: this.generateUniqueId('tool', library.items),
      name: cleanName,
      url: normalizedUrl,
      description: payload.description?.trim() ?? '',
      categoryId: payload.categoryId,
      favicon: resolveAutoFavicon(normalizedUrl, payload.favicon),
      createdAt: now,
      updatedAt: now
    }

    library.items.unshift(tool)
    await this.persist(profileId, library)

    return { ok: true, tool: { ...tool } }
  }

  public async updateTool(
    profileId: string,
    payload: UpdateToolPayload
  ): Promise<ToolActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)
    const target = library.items.find((item) => item.id === payload.toolId)
    if (!target) {
      return { ok: false, error: 'No se encontró la herramienta especificada.' }
    }

    if (payload.name !== undefined) {
      const cleanName = payload.name.trim()
      if (!cleanName) {
        return { ok: false, error: 'El nombre de la herramienta no puede estar vacío.' }
      }
      target.name = cleanName
    }

    if (payload.url !== undefined) {
      const normalizedUrl = normalizeToolUrl(payload.url)
      if (!normalizedUrl) {
        return {
          ok: false,
          error: 'Solo se permiten herramientas con direcciones http:// o https:// válidas.'
        }
      }
      const duplicate = library.items.some(
        (item) => item.id !== target.id && item.url === normalizedUrl
      )
      if (duplicate) {
        return { ok: false, error: 'Ya existe otra herramienta con esa misma URL.' }
      }
      if (target.url !== normalizedUrl) {
        target.url = normalizedUrl
        if (payload.favicon === undefined) {
          target.favicon = resolveAutoFavicon(normalizedUrl, null)
        }
      }
    }

    if (payload.description !== undefined) {
      target.description = payload.description.trim()
    }

    if (payload.categoryId !== undefined) {
      const categoryExists = library.categories.some((cat) => cat.id === payload.categoryId)
      if (!categoryExists) {
        return { ok: false, error: 'La categoría seleccionada no existe.' }
      }
      target.categoryId = payload.categoryId
    }

    if (payload.favicon !== undefined) {
      target.favicon = resolveAutoFavicon(target.url, payload.favicon)
    }

    target.updatedAt = Date.now()
    await this.persist(profileId, library)

    return { ok: true, tool: { ...target } }
  }

  public async removeTool(profileId: string, toolId: string): Promise<ToolActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)
    const idx = library.items.findIndex((item) => item.id === toolId)
    if (idx === -1) {
      return { ok: false, error: 'No se encontró la herramienta especificada.' }
    }

    const [removed] = library.items.splice(idx, 1)
    await this.persist(profileId, library)
    return { ok: true, tool: { ...removed } }
  }

  public async reorderTool(
    profileId: string,
    payload: ReorderToolPayload
  ): Promise<ToolActionResult> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)

    if (payload.draggedToolId === payload.targetToolId) {
      const same = library.items.find((item) => item.id === payload.draggedToolId)
      return same
        ? { ok: true, tool: { ...same } }
        : { ok: false, error: 'No se encontró la herramienta especificada.' }
    }

    const draggedIdx = library.items.findIndex((item) => item.id === payload.draggedToolId)
    if (draggedIdx === -1) {
      return { ok: false, error: 'No se encontró la herramienta a mover.' }
    }

    const [dragged] = library.items.splice(draggedIdx, 1)
    const targetIdx = library.items.findIndex((item) => item.id === payload.targetToolId)
    if (targetIdx === -1) {
      library.items.splice(draggedIdx, 0, dragged)
      return { ok: false, error: 'No se encontró la herramienta de destino.' }
    }

    const insertAt = payload.position === 'before' ? targetIdx : targetIdx + 1
    library.items.splice(insertAt, 0, dragged)
    await this.persist(profileId, library)
    return { ok: true, tool: { ...dragged } }
  }

  public async exportLibrary(profileId: string): Promise<{
    format: 'nexo-tools-library'
    version: 1
    exportedAt: number
    categories: { id: string; name: string; color: string }[]
    items: {
      name: string
      url: string
      description: string
      categoryId: string
      categoryName: string
      favicon: string | null
    }[]
  }> {
    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)
    const catNameById = new Map(library.categories.map((cat) => [cat.id, cat.name]))

    return {
      format: 'nexo-tools-library',
      version: 1,
      exportedAt: Date.now(),
      categories: library.categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        color: cat.color
      })),
      items: library.items.map((item) => ({
        name: item.name,
        url: item.url,
        description: item.description,
        categoryId: item.categoryId,
        categoryName: catNameById.get(item.categoryId) ?? library.categories[0]?.name ?? 'General',
        favicon: item.favicon
      }))
    }
  }

  public async importLibrary(profileId: string, rawData: unknown): Promise<ToolsImportResult> {
    const parsed = toolsExportFileSchema.safeParse(rawData)
    if (!parsed.success) {
      return {
        ok: false,
        error:
          'El archivo seleccionado no corresponde a una biblioteca válida exportada desde Nexo.'
      }
    }

    await this.ensureLoaded(profileId)
    const library = this.getOrCreateLibrary(profileId)

    const catByLowerName = new Map<string, ToolCategory>()
    for (const existingCat of library.categories) {
      catByLowerName.set(existingCat.name.trim().toLowerCase(), existingCat)
    }

    const importedIdToLocalId = new Map<string, string>()
    let createdCategoriesCount = 0

    const ensureCategoryByName = (name: string, color?: string): string => {
      const cleanName = name.trim()
      const lower = cleanName.toLowerCase()
      const existing = catByLowerName.get(lower)
      if (existing) {
        return existing.id
      }
      if (library.categories.length >= MAX_TOOL_CATEGORIES_PER_PROFILE) {
        return library.categories[0].id
      }
      const created: ToolCategory = {
        id: this.generateUniqueId('cat', library.categories),
        name: cleanName,
        color: color ?? GROUP_COLORS[library.categories.length % GROUP_COLORS.length],
        order: library.categories.length,
        createdAt: Date.now()
      }
      library.categories.push(created)
      catByLowerName.set(lower, created)
      createdCategoriesCount += 1
      return created.id
    }

    for (const incomingCat of parsed.data.categories) {
      const localId = ensureCategoryByName(incomingCat.name, incomingCat.color)
      if (incomingCat.id) {
        importedIdToLocalId.set(incomingCat.id, localId)
      }
    }

    const existingUrls = new Set(library.items.map((item) => item.url))
    let importedToolsCount = 0
    let skippedDuplicatesCount = 0
    let skippedInvalidCount = 0
    const newTools: ToolItem[] = []

    for (const incomingItem of parsed.data.items) {
      if (library.items.length + newTools.length >= MAX_TOOLS_PER_PROFILE) {
        break
      }

      const normalizedUrl = normalizeToolUrl(incomingItem.url)
      if (!normalizedUrl) {
        skippedInvalidCount += 1
        continue
      }

      if (existingUrls.has(normalizedUrl)) {
        skippedDuplicatesCount += 1
        continue
      }

      let targetCategoryId: string | undefined
      if (incomingItem.categoryId && importedIdToLocalId.has(incomingItem.categoryId)) {
        targetCategoryId = importedIdToLocalId.get(incomingItem.categoryId)
      } else if (incomingItem.categoryName) {
        targetCategoryId = ensureCategoryByName(incomingItem.categoryName)
      }
      if (!targetCategoryId) {
        targetCategoryId = library.categories[0].id
      }

      const now = Date.now()
      const tool: ToolItem = {
        id: this.generateUniqueId('tool', [...library.items, ...newTools]),
        name: incomingItem.name.trim(),
        url: normalizedUrl,
        description: incomingItem.description.trim(),
        categoryId: targetCategoryId,
        favicon: resolveAutoFavicon(normalizedUrl, incomingItem.favicon),
        createdAt: now,
        updatedAt: now
      }

      existingUrls.add(normalizedUrl)
      newTools.push(tool)
      importedToolsCount += 1
    }

    if (newTools.length > 0) {
      library.items.unshift(...newTools)
    }

    if (createdCategoriesCount > 0 || importedToolsCount > 0) {
      await this.persist(profileId, library)
    }

    return {
      ok: true,
      importedToolsCount,
      createdCategoriesCount,
      skippedDuplicatesCount,
      skippedInvalidCount
    }
  }

  public unloadProfile(profileId: string): void {
    this.librariesByProfile.delete(profileId)
    this.loadedProfiles.delete(profileId)
  }

  private getOrCreateLibrary(profileId: string): ToolsLibraryState {
    let library = this.librariesByProfile.get(profileId)
    if (!library) {
      library = {
        categories: createDefaultCategories(),
        items: []
      }
      this.librariesByProfile.set(profileId, library)
    }
    return library
  }

  private async persist(profileId: string, library: ToolsLibraryState): Promise<void> {
    await this.storage.saveProfileTools(profileId, {
      categories: library.categories.map((cat) => ({ ...cat })),
      items: library.items.map((item) => ({ ...item }))
    })
  }

  private generateUniqueId(prefix: string, existing: readonly { id: string }[]): string {
    let candidate = `${prefix}-${randomUUID().slice(0, 8)}`
    while (existing.some((entry) => entry.id === candidate)) {
      candidate = `${prefix}-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }
}
