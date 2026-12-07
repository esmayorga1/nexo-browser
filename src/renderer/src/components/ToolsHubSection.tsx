import { useMemo, useState, type DragEvent, type FormEvent, type JSX } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  FolderPlus,
  Globe,
  GripVertical,
  PanelRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Wrench,
  X
} from 'lucide-react'
import { GROUP_COLORS } from '@shared/constants'
import type { ToolItem } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

const DESKTOP_TOOL_DRAG_MIME = 'application/x-nexo-desktop-tool-id'
const DESKTOP_CAT_DRAG_MIME = 'application/x-nexo-desktop-cat-id'

type DropPosition = 'before' | 'after'

function extractHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).host || rawUrl
  } catch {
    return rawUrl
  }
}

function ToolFavicon({ favicon, name }: { favicon: string | null; name: string }): JSX.Element {
  const [failed, setFailed] = useState<boolean>(false)

  if (favicon && !failed) {
    return (
      <img
        src={favicon}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-5 w-5 shrink-0 rounded-xs object-contain"
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#eff4ff] text-[11px] font-bold text-[#2563eb] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]"
    >
      {name.trim().charAt(0).toUpperCase() || <Globe className="h-3.5 w-3.5" />}
    </span>
  )
}

export function ToolsHubSection(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const createTab = useBrowserStore((state) => state.createTab)
  const closeHubModal = useBrowserStore((state) => state.closeHubModal)
  const openSaveToolModal = useBrowserStore((state) => state.openSaveToolModal)
  const createToolCategory = useBrowserStore((state) => state.createToolCategory)
  const updateToolCategory = useBrowserStore((state) => state.updateToolCategory)
  const deleteToolCategory = useBrowserStore((state) => state.deleteToolCategory)
  const reorderToolCategory = useBrowserStore((state) => state.reorderToolCategory)
  const removeTool = useBrowserStore((state) => state.removeTool)
  const reorderTool = useBrowserStore((state) => state.reorderTool)
  const exportToolsLibrary = useBrowserStore((state) => state.exportToolsLibrary)
  const importToolsLibrary = useBrowserStore((state) => state.importToolsLibrary)
  const navigateSidePanel = useBrowserStore((state) => state.navigateSidePanel)

  const categories = snapshot?.tools.categories ?? []
  const tools = snapshot?.tools.items ?? []
  const activeTab =
    snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null

  const [query, setQuery] = useState<string>('')
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL')
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null)
  const [draggingCatId, setDraggingCatId] = useState<string | null>(null)
  const [catDropTarget, setCatDropTarget] = useState<{
    catId: string
    position: DropPosition
  } | null>(null)
  const [draggingToolId, setDraggingToolId] = useState<string | null>(null)
  const [toolDropTarget, setToolDropTarget] = useState<{
    toolId: string
    position: DropPosition
  } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [isTransferring, setIsTransferring] = useState<boolean>(false)

  // Crear nueva categoría inline
  const [isCreatingCat, setIsCreatingCat] = useState<boolean>(false)
  const [newCatName, setNewCatName] = useState<string>('')
  const [newCatColor, setNewCatColor] = useState<string>(GROUP_COLORS[0])

  // Editar categoría seleccionada inline
  const [editingCatId, setEditingCatId] = useState<string | null>(null)
  const [editCatName, setEditCatName] = useState<string>('')
  const [editCatColor, setEditCatColor] = useState<string>(GROUP_COLORS[0])

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories]
  )

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of tools) {
      map.set(item.categoryId, (map.get(item.categoryId) ?? 0) + 1)
    }
    return map
  }, [tools])

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tools.filter((item) => {
      if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) {
        return false
      }
      if (!q) return true
      const catName = categoryById.get(item.categoryId)?.name.toLowerCase() ?? ''
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        catName.includes(q)
      )
    })
  }, [tools, selectedCategoryId, query, categoryById])

  const canQuickSaveActivePage = Boolean(
    activeTab &&
      !activeTab.isInternal &&
      activeTab.url &&
      !tools.some((item) => item.url === activeTab.url)
  )

  const selectedCategory =
    selectedCategoryId !== 'ALL' ? categoryById.get(selectedCategoryId) ?? null : null

  const handleOpenTool = async (tool: ToolItem): Promise<void> => {
    await closeHubModal()
    await createTab(tool.url)
  }

  const handleOpenToolInSidePanel = async (tool: ToolItem): Promise<void> => {
    await closeHubModal()
    await navigateSidePanel({ input: tool.url })
  }

  const handleCreateCategory = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const cleanName = newCatName.trim()
    if (!cleanName) {
      setActionError('Escribe un nombre para la categoría.')
      return
    }
    setActionError(null)
    const res = await createToolCategory({ name: cleanName, color: newCatColor })
    if (!res.ok || !res.category) {
      setActionError(res.error ?? 'No se pudo crear la categoría.')
      return
    }
    setNewCatName('')
    setNewCatColor(GROUP_COLORS[(categories.length + 1) % GROUP_COLORS.length])
    setIsCreatingCat(false)
    setSelectedCategoryId(res.category.id)
  }

  const handleSaveCategoryEdit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!editingCatId) return
    const cleanName = editCatName.trim()
    if (!cleanName) {
      setActionError('El nombre de la categoría no puede estar vacío.')
      return
    }
    setActionError(null)
    const res = await updateToolCategory({
      categoryId: editingCatId,
      name: cleanName,
      color: editCatColor
    })
    if (!res.ok) {
      setActionError(res.error ?? 'No se pudo actualizar la categoría.')
      return
    }
    setEditingCatId(null)
  }

  const handleDeleteCategory = async (categoryId: string): Promise<void> => {
    setActionError(null)
    const res = await deleteToolCategory(categoryId)
    if (!res.ok) {
      setActionError(res.error ?? 'No se pudo eliminar la categoría.')
      return
    }
    if (selectedCategoryId === categoryId) {
      setSelectedCategoryId('ALL')
    }
    if (editingCatId === categoryId) {
      setEditingCatId(null)
    }
  }

  const handleExportTools = async (): Promise<void> => {
    if (isTransferring) return
    setIsTransferring(true)
    setActionError(null)
    setStatusMessage(null)
    try {
      const result = await exportToolsLibrary()
      if (result.canceled) return
      if (!result.ok) {
        setActionError(result.error ?? 'No se pudo exportar la biblioteca de herramientas.')
        return
      }
      const toolsCount = result.exportedToolsCount ?? 0
      const catsCount = result.exportedCategoriesCount ?? 0
      setStatusMessage(
        `Biblioteca exportada correctamente (${toolsCount} ${toolsCount === 1 ? 'herramienta' : 'herramientas'} y ${catsCount} ${catsCount === 1 ? 'categoría' : 'categorías'}).`
      )
    } finally {
      setIsTransferring(false)
    }
  }

  const handleImportTools = async (): Promise<void> => {
    if (isTransferring) return
    setIsTransferring(true)
    setActionError(null)
    setStatusMessage(null)
    try {
      const result = await importToolsLibrary()
      if (result.canceled) return
      if (!result.ok) {
        setActionError(result.error ?? 'No se pudo importar la biblioteca de herramientas.')
        return
      }
      const imported = result.importedToolsCount ?? 0
      const createdCats = result.createdCategoriesCount ?? 0
      const duplicates = result.skippedDuplicatesCount ?? 0
      const invalid = result.skippedInvalidCount ?? 0
      const parts: string[] = [
        `${imported} ${imported === 1 ? 'herramienta importada' : 'herramientas importadas'}`
      ]
      if (createdCats > 0) {
        parts.push(
          `${createdCats} ${createdCats === 1 ? 'categoría nueva' : 'categorías nuevas'}`
        )
      }
      if (duplicates > 0) {
        parts.push(`${duplicates} ya ${duplicates === 1 ? 'existía' : 'existían'}`)
      }
      if (invalid > 0) {
        parts.push(`${invalid} omitidas por URL inválida`)
      }
      setStatusMessage(`Importación completada: ${parts.join(', ')}.`)
    } finally {
      setIsTransferring(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Barra superior: buscador + guardar actual + agregar nueva */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748b] dark:text-[#94a3b8]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar herramienta por nombre, descripción, URL o categoría..."
            aria-label="Buscar en biblioteca de herramientas"
            className="h-9 w-full rounded-xl border border-[#e2e5ec] bg-[#f8f9fb] pr-8 pl-9 text-xs text-[#111827] placeholder-[#64748b] outline-none transition-colors focus:border-[#2563eb] focus:bg-[#ffffff] dark:border-[#2a303d] dark:bg-[#111318] dark:text-[#f3f4f6] dark:placeholder-[#94a3b8] dark:focus:border-[#3b82f6] dark:focus:bg-[#1a1f2c]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda de herramientas"
              className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[#64748b] hover:bg-[#e8ebf1] dark:text-[#94a3b8] dark:hover:bg-[#252b3b]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canQuickSaveActivePage && activeTab && (
            <button
              type="button"
              onClick={() =>
                void openSaveToolModal({
                  name: activeTab.title,
                  url: activeTab.url,
                  favicon: activeTab.favicon,
                  categoryId:
                    selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0]?.id
                })
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#2563eb]/40 bg-[#eff4ff] px-3 text-xs font-semibold text-[#1d4ed8] transition-colors hover:bg-[#e1ebff] dark:border-[#3b82f6]/50 dark:bg-[#2563eb]/20 dark:text-[#93c5fd] dark:hover:bg-[#2563eb]/30"
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Guardar página actual</span>
            </button>
          )}

          <button
            type="button"
            disabled={isTransferring}
            onClick={() => void handleImportTools()}
            title="Importar categorías y herramientas desde un archivo JSON"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-[#334155] transition-colors hover:border-[#cfd6e4] hover:bg-[#f5f7fb] disabled:opacity-50 dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#cbd5e1] dark:hover:border-[#3a4358] dark:hover:bg-[#23293a]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Importar</span>
          </button>

          <button
            type="button"
            disabled={isTransferring}
            onClick={() => void handleExportTools()}
            title="Exportar toda tu biblioteca de herramientas y categorías a un archivo JSON"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-[#334155] transition-colors hover:border-[#cfd6e4] hover:bg-[#f5f7fb] disabled:opacity-50 dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#cbd5e1] dark:hover:border-[#3a4358] dark:hover:bg-[#23293a]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exportar</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void openSaveToolModal({
                name: '',
                url: '',
                description: '',
                favicon: null,
                categoryId:
                  selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0]?.id
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#2563eb] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agregar herramienta</span>
          </button>
        </div>
      </div>

      {/* Categorías */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId('ALL')
              setEditingCatId(null)
            }}
            className={[
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              selectedCategoryId === 'ALL'
                ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:border-[#cfd6e4] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#cbd5e1] dark:hover:border-[#3a4358]'
            ].join(' ')}
          >
            <span>Todas</span>
            <span className="rounded-full bg-black/5 px-1.5 py-0.2 text-[10px] dark:bg-white/10">
              {tools.length}
            </span>
          </button>

          {categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id
            const count = countByCategory.get(cat.id) ?? 0
            const isDraggingCat = draggingCatId === cat.id
            const catDropPos = catDropTarget?.catId === cat.id ? catDropTarget.position : null

            return (
              <button
                key={cat.id}
                type="button"
                draggable
                onDragStart={(event: DragEvent<HTMLButtonElement>) => {
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData(DESKTOP_CAT_DRAG_MIME, cat.id)
                  setDraggingCatId(cat.id)
                }}
                onDragEnd={() => {
                  setDraggingCatId(null)
                  setCatDropTarget(null)
                }}
                onDragOver={(event: DragEvent<HTMLButtonElement>) => {
                  if (!draggingCatId || draggingCatId === cat.id) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  const rect = event.currentTarget.getBoundingClientRect()
                  const midX = rect.left + rect.width / 2
                  setCatDropTarget({
                    catId: cat.id,
                    position: event.clientX < midX ? 'before' : 'after'
                  })
                }}
                onDragLeave={() => {
                  if (catDropTarget?.catId === cat.id) setCatDropTarget(null)
                }}
                onDrop={(event: DragEvent<HTMLButtonElement>) => {
                  event.preventDefault()
                  const draggedId =
                    event.dataTransfer.getData(DESKTOP_CAT_DRAG_MIME) || draggingCatId
                  const pos: DropPosition = catDropPos ?? 'after'
                  setDraggingCatId(null)
                  setCatDropTarget(null)
                  if (draggedId && draggedId !== cat.id) {
                    void reorderToolCategory({
                      draggedCategoryId: draggedId,
                      targetCategoryId: cat.id,
                      position: pos
                    })
                  }
                }}
                onClick={() => {
                  setSelectedCategoryId(cat.id)
                  setEditingCatId(null)
                }}
                title={`${cat.name} (${count}) · Arrastra para cambiar el orden`}
                className={[
                  'relative inline-flex cursor-grab select-none items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all active:cursor-grabbing',
                  isSelected
                    ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                    : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:border-[#cfd6e4] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#cbd5e1] dark:hover:border-[#3a4358]',
                  isDraggingCat ? 'opacity-40' : ''
                ].join(' ')}
              >
                {catDropPos === 'before' && (
                  <span className="pointer-events-none absolute top-1 bottom-1 -left-1.5 w-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                )}
                {catDropPos === 'after' && (
                  <span className="pointer-events-none absolute top-1 -right-1.5 bottom-1 w-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                )}
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: cat.color }}
                  className="h-2 w-2 shrink-0 rounded-full"
                />
                <span>{cat.name}</span>
                <span className="rounded-full bg-black/5 px-1.5 py-0.2 text-[10px] dark:bg-white/10">
                  {count}
                </span>
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => {
              setIsCreatingCat((prev) => !prev)
              setEditingCatId(null)
              setActionError(null)
            }}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#cbd5e1] px-2.5 py-1 text-xs font-medium text-[#64748b] transition-colors hover:border-[#2563eb] hover:text-[#2563eb] dark:border-[#374157] dark:text-[#94a3b8] dark:hover:border-[#3b82f6] dark:hover:text-[#60a5fa]"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nueva categoría</span>
          </button>
        </div>

        {/* Controles rápidos de la categoría seleccionada */}
        {selectedCategory && editingCatId !== selectedCategory.id && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e4e8f1] bg-[#f8f9fc] px-3 py-2 text-xs dark:border-[#262d3d] dark:bg-[#121621]">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                style={{ backgroundColor: selectedCategory.color }}
                className="h-2.5 w-2.5 rounded-full"
              />
              <span className="font-semibold text-[#111827] dark:text-[#f3f4f6]">
                {selectedCategory.name}
              </span>
              <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                ({countByCategory.get(selectedCategory.id) ?? 0}{' '}
                {(countByCategory.get(selectedCategory.id) ?? 0) === 1
                  ? 'herramienta'
                  : 'herramientas'}
                )
              </span>
            </div>

            <div className="flex items-center gap-1">
              {(() => {
                const catIdx = categories.findIndex((c) => c.id === selectedCategory.id)
                const prevCat = catIdx > 0 ? categories[catIdx - 1] : null
                const nextCat =
                  catIdx >= 0 && catIdx < categories.length - 1 ? categories[catIdx + 1] : null
                return (
                  <>
                    <button
                      type="button"
                      disabled={!prevCat}
                      onClick={() => {
                        if (prevCat) {
                          void reorderToolCategory({
                            draggedCategoryId: selectedCategory.id,
                            targetCategoryId: prevCat.id,
                            position: 'before'
                          })
                        }
                      }}
                      title="Mover categoría hacia la izquierda"
                      className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-[#475569] hover:bg-[#e8edf5] hover:text-[#111827] disabled:opacity-35 dark:text-[#cbd5e1] dark:hover:bg-[#23293a]"
                    >
                      <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={!nextCat}
                      onClick={() => {
                        if (nextCat) {
                          void reorderToolCategory({
                            draggedCategoryId: selectedCategory.id,
                            targetCategoryId: nextCat.id,
                            position: 'after'
                          })
                        }
                      }}
                      title="Mover categoría hacia la derecha"
                      className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-[#475569] hover:bg-[#e8edf5] hover:text-[#111827] disabled:opacity-35 dark:text-[#cbd5e1] dark:hover:bg-[#23293a]"
                    >
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </>
                )
              })()}

              <button
                type="button"
                onClick={() => {
                  setEditingCatId(selectedCategory.id)
                  setEditCatName(selectedCategory.name)
                  setEditCatColor(selectedCategory.color)
                  setIsCreatingCat(false)
                  setActionError(null)
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#475569] hover:bg-[#e8edf5] hover:text-[#111827] dark:text-[#cbd5e1] dark:hover:bg-[#23293a]"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                <span>Renombrar</span>
              </button>

              {categories.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleDeleteCategory(selectedCategory.id)}
                  title="Eliminar categoría (las herramientas se moverán a otra categoría disponible)"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Eliminar categoría</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Formulario inline para crear categoría */}
        {isCreatingCat && (
          <form
            onSubmit={(event) => void handleCreateCategory(event)}
            className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#dfe4ee] bg-[#f8f9fc] p-3 dark:border-[#2a3142] dark:bg-[#121621]"
          >
            <input
              type="text"
              maxLength={48}
              value={newCatName}
              onChange={(event) => setNewCatName(event.target.value)}
              placeholder="Ej. Investigación, Finanzas, IA Generativa..."
              autoFocus
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-[#dce2ee] bg-[#ffffff] px-2.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2c3447] dark:bg-[#1a1f2c] dark:text-[#f3f4f6]"
            />

            <div className="flex items-center gap-1.5">
              {GROUP_COLORS.map((swatch) => {
                const selected = newCatColor.toLowerCase() === swatch.toLowerCase()
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setNewCatColor(swatch)}
                    aria-label={`Color ${swatch}`}
                    style={{ backgroundColor: swatch }}
                    className={[
                      'flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110',
                      selected
                        ? 'ring-2 ring-[#111827] ring-offset-1 dark:ring-[#f3f4f6] dark:ring-offset-[#121621]'
                        : ''
                    ].join(' ')}
                  >
                    {selected && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsCreatingCat(false)}
                className="h-8 rounded-lg px-2.5 text-xs font-medium text-[#64748b] hover:bg-[#e8edf5] dark:text-[#94a3b8] dark:hover:bg-[#23293a]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-8 rounded-lg bg-[#2563eb] px-3 text-xs font-semibold text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
              >
                Crear categoría
              </button>
            </div>
          </form>
        )}

        {/* Formulario inline para renombrar categoría */}
        {editingCatId && (
          <form
            onSubmit={(event) => void handleSaveCategoryEdit(event)}
            className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#dfe4ee] bg-[#f8f9fc] p-3 dark:border-[#2a3142] dark:bg-[#121621]"
          >
            <input
              type="text"
              maxLength={48}
              value={editCatName}
              onChange={(event) => setEditCatName(event.target.value)}
              autoFocus
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-[#dce2ee] bg-[#ffffff] px-2.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2c3447] dark:bg-[#1a1f2c] dark:text-[#f3f4f6]"
            />

            <div className="flex items-center gap-1.5">
              {GROUP_COLORS.map((swatch) => {
                const selected = editCatColor.toLowerCase() === swatch.toLowerCase()
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setEditCatColor(swatch)}
                    aria-label={`Color ${swatch}`}
                    style={{ backgroundColor: swatch }}
                    className={[
                      'flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110',
                      selected
                        ? 'ring-2 ring-[#111827] ring-offset-1 dark:ring-[#f3f4f6] dark:ring-offset-[#121621]'
                        : ''
                    ].join(' ')}
                  >
                    {selected && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditingCatId(null)}
                className="h-8 rounded-lg px-2.5 text-xs font-medium text-[#64748b] hover:bg-[#e8edf5] dark:text-[#94a3b8] dark:hover:bg-[#23293a]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-8 rounded-lg bg-[#2563eb] px-3 text-xs font-semibold text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
              >
                Guardar
              </button>
            </div>
          </form>
        )}

        {statusMessage && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/35 dark:text-emerald-200"
          >
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Cerrar notificación"
              className="rounded p-0.5 text-emerald-700 hover:bg-emerald-200/60 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {actionError && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {actionError}
          </p>
        )}
      </div>

      {/* Cuadrícula de herramientas */}
      {filteredTools.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8dfec] bg-[#f8f9fc]/70 px-6 py-12 text-center dark:border-[#2a3142] dark:bg-[#121621]/60">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]">
            <Wrench className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
            {tools.length === 0
              ? 'Tu biblioteca de herramientas está vacía'
              : 'No se encontraron herramientas con ese filtro'}
          </p>
          <p className="mt-1 max-w-md text-xs text-[#64748b] dark:text-[#94a3b8]">
            {tools.length === 0
              ? 'Guarda tus aplicaciones web favoritas por categoría o usa el botón de llave en la barra de direcciones mientras navegas.'
              : 'Prueba con otro término de búsqueda o cambia la categoría seleccionada.'}
          </p>
          <button
            type="button"
            onClick={() =>
              void openSaveToolModal({
                name: '',
                url: '',
                description: '',
                favicon: null,
                categoryId:
                  selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0]?.id
              })
            }
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2563eb] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agregar primera herramienta</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="grid select-none grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTools.map((tool, idx) => {
              const category = categoryById.get(tool.categoryId)
              const host = extractHost(tool.url)
              const isSelected = selectedToolId === tool.id
              const isDragging = draggingToolId === tool.id
              const dropPos = toolDropTarget?.toolId === tool.id ? toolDropTarget.position : null
              const prevTool = idx > 0 ? filteredTools[idx - 1] : null
              const nextTool = idx < filteredTools.length - 1 ? filteredTools[idx + 1] : null

              return (
                <div
                  key={tool.id}
                  draggable
                  onDragStart={(event: DragEvent<HTMLDivElement>) => {
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData(DESKTOP_TOOL_DRAG_MIME, tool.id)
                    setDraggingToolId(tool.id)
                  }}
                  onDragEnd={() => {
                    setDraggingToolId(null)
                    setToolDropTarget(null)
                  }}
                  onDragOver={(event: DragEvent<HTMLDivElement>) => {
                    if (!draggingToolId || draggingToolId === tool.id) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    const rect = event.currentTarget.getBoundingClientRect()
                    const midX = rect.left + rect.width / 2
                    setToolDropTarget({
                      toolId: tool.id,
                      position: event.clientX < midX ? 'before' : 'after'
                    })
                  }}
                  onDragLeave={() => {
                    if (toolDropTarget?.toolId === tool.id) setToolDropTarget(null)
                  }}
                  onDrop={(event: DragEvent<HTMLDivElement>) => {
                    event.preventDefault()
                    const draggedId =
                      event.dataTransfer.getData(DESKTOP_TOOL_DRAG_MIME) || draggingToolId
                    const pos: DropPosition = dropPos ?? 'after'
                    setDraggingToolId(null)
                    setToolDropTarget(null)
                    if (draggedId && draggedId !== tool.id) {
                      void reorderTool({
                        draggedToolId: draggedId,
                        targetToolId: tool.id,
                        position: pos
                      })
                    }
                  }}
                  onClick={() =>
                    setSelectedToolId((prev) => (prev === tool.id ? null : tool.id))
                  }
                  onDoubleClick={() => void handleOpenTool(tool)}
                  title="Clic para seleccionar · Doble clic o botón Abrir para ir al sitio · Arrastra para reordenar"
                  className={[
                    'group relative flex cursor-grab flex-col justify-between gap-3 rounded-xl border p-3.5 text-left transition-all duration-150 active:cursor-grabbing',
                    isSelected
                      ? 'border-[#2563eb]/60 bg-[#f8fbff] shadow-[0_6px_20px_-10px_rgba(37,99,235,0.28)] dark:border-[#3b82f6]/60 dark:bg-[#1e2638]'
                      : 'border-[#e2e5ec] bg-[#ffffff] hover:border-[#cfd6e4] dark:border-[#2a303d] dark:bg-[#1b202b] dark:hover:border-[#3a4358]',
                    isDragging ? 'opacity-40' : ''
                  ].join(' ')}
                >
                  {dropPos === 'before' && (
                    <span className="pointer-events-none absolute top-2 bottom-2 -left-1.5 w-1 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                  )}
                  {dropPos === 'after' && (
                    <span className="pointer-events-none absolute top-2 -right-1.5 bottom-2 w-1 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                  )}

                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <GripVertical
                          className="h-3.5 w-3.5 shrink-0 text-[#94a3b8] opacity-40 transition-opacity group-hover:opacity-100"
                          aria-hidden="true"
                        />
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e8ecf4] bg-[#f8f9fc] dark:border-[#2a3142] dark:bg-[#141824]">
                          <ToolFavicon favicon={tool.favicon} name={tool.name} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="truncate text-[13px] font-semibold text-[#0f172a] dark:text-[#f8fafc]">
                            {tool.name}
                          </h4>
                          <p className="truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                            {host}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          void handleOpenTool(tool)
                        }}
                        aria-label={`Abrir ${tool.name}`}
                        title="Abrir en nueva pestaña"
                        className={[
                          'inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                          isSelected
                            ? 'bg-[#2563eb] text-white hover:bg-[#1d4ed8]'
                            : 'bg-[#2563eb]/10 text-[#1d4ed8] hover:bg-[#2563eb]/20 dark:bg-[#3b82f6]/20 dark:text-[#93c5fd] dark:hover:bg-[#3b82f6]/30'
                        ].join(' ')}
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span>Abrir</span>
                      </button>
                    </div>

                    {tool.description && (
                      <p className="line-clamp-2 text-[11.5px] leading-relaxed text-[#475569] dark:text-[#cbd5e1]">
                        {tool.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#eef1f6] pt-2.5 dark:border-[#262d3d]">
                    {category ? (
                      <span className="inline-flex max-w-[52%] items-center gap-1.5 truncate rounded-full bg-[#f3f5fa] px-2 py-0.5 text-[10.5px] font-medium text-[#475569] dark:bg-[#242b3c] dark:text-[#cbd5e1]">
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: category.color }}
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                        />
                        <span className="truncate">{category.name}</span>
                      </span>
                    ) : (
                      <span />
                    )}

                    <div
                      className="flex shrink-0 items-center gap-0.5"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={!prevTool}
                        onClick={() => {
                          if (prevTool) {
                            void reorderTool({
                              draggedToolId: tool.id,
                              targetToolId: prevTool.id,
                              position: 'before'
                            })
                          }
                        }}
                        aria-label={`Mover ${tool.name} antes`}
                        title="Mover antes"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e8edf5] hover:text-[#0f172a] disabled:opacity-30 dark:text-[#94a3b8] dark:hover:bg-[#2a3142] dark:hover:text-[#f8fafc]"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        disabled={!nextTool}
                        onClick={() => {
                          if (nextTool) {
                            void reorderTool({
                              draggedToolId: tool.id,
                              targetToolId: nextTool.id,
                              position: 'after'
                            })
                          }
                        }}
                        aria-label={`Mover ${tool.name} después`}
                        title="Mover después"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e8edf5] hover:text-[#0f172a] disabled:opacity-30 dark:text-[#94a3b8] dark:hover:bg-[#2a3142] dark:hover:text-[#f8fafc]"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleOpenToolInSidePanel(tool)}
                        aria-label={`Abrir ${tool.name} en panel lateral`}
                        title="Abrir en panel lateral"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e8edf5] hover:text-[#2563eb] dark:text-[#94a3b8] dark:hover:bg-[#2a3142] dark:hover:text-[#60a5fa]"
                      >
                        <PanelRight className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void openSaveToolModal({
                            toolId: tool.id,
                            name: tool.name,
                            url: tool.url,
                            description: tool.description,
                            categoryId: tool.categoryId,
                            favicon: tool.favicon
                          })
                        }
                        aria-label={`Editar herramienta ${tool.name}`}
                        title="Editar herramienta"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e8edf5] hover:text-[#0f172a] dark:text-[#94a3b8] dark:hover:bg-[#2a3142] dark:hover:text-[#f8fafc]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void removeTool(tool.id)}
                        aria-label={`Eliminar herramienta ${tool.name}`}
                        title="Eliminar herramienta"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-[#94a3b8] dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
          <p className="text-center text-[11px] text-[#94a3b8]">
            Arrastra categorías o herramientas para ordenarlas · Usa el botón <strong>Abrir</strong> o doble clic para abrir una página
          </p>
        </div>
      )}
    </div>
  )
}
