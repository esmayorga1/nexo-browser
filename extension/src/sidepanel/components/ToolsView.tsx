import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type JSX
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  Download,
  ExternalLink,
  FolderPlus,
  Globe,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Wrench,
  X
} from 'lucide-react'
import { GROUP_COLORS } from '@shared/constants'
import { isAllowedRemoteUrl } from '@shared/url'
import type { ToolItem } from '../../types/extension'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'

const TOOL_DRAG_MIME = 'application/x-nexo-ext-tool-id'
const CATEGORY_DRAG_MIME = 'application/x-nexo-ext-category-id'

type DropPosition = 'before' | 'after'

function ToolFavicon({
  favicon,
  name,
  accentColor
}: {
  favicon: string | null
  name: string
  accentColor?: string
}): JSX.Element {
  const [failed, setFailed] = useState(false)

  if (favicon && !failed) {
    return (
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-black/[0.035] dark:bg-white/[0.06]">
        <img
          src={favicon}
          alt=""
          onError={() => setFailed(true)}
          className="h-4 w-4 rounded-xs object-contain"
          loading="lazy"
        />
      </div>
    )
  }

  const initial = name.trim().charAt(0).toUpperCase()
  return (
    <div
      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold"
      style={{
        backgroundColor: accentColor ? `${accentColor}1a` : 'rgba(100,116,139,0.12)',
        color: accentColor ?? '#64748b'
      }}
    >
      {initial || <Globe className="h-3.5 w-3.5" />}
    </div>
  )
}

export function ToolsView(): JSX.Element {
  const library = useNexoExtensionStore((s) => s.persisted.tools)
  const tabs = useNexoExtensionStore((s) => s.tabs)
  const newTab = useNexoExtensionStore((s) => s.newTab)
  const addTool = useNexoExtensionStore((s) => s.addTool)
  const updateTool = useNexoExtensionStore((s) => s.updateTool)
  const removeTool = useNexoExtensionStore((s) => s.removeTool)
  const reorderTool = useNexoExtensionStore((s) => s.reorderTool)
  const addToolCategory = useNexoExtensionStore((s) => s.addToolCategory)
  const deleteToolCategory = useNexoExtensionStore((s) => s.deleteToolCategory)
  const reorderToolCategory = useNexoExtensionStore((s) => s.reorderToolCategory)
  const exportToolsJson = useNexoExtensionStore((s) => s.exportToolsJson)
  const importToolsJson = useNexoExtensionStore((s) => s.importToolsJson)

  const [query, setQuery] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all')
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null)
  const [draggingToolId, setDraggingToolId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ toolId: string; position: DropPosition } | null>(
    null
  )
  const [draggingCatId, setDraggingCatId] = useState<string | null>(null)
  const [catDropTarget, setCatDropTarget] = useState<{
    catId: string
    position: DropPosition
  } | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingToolId, setEditingToolId] = useState<string | null>(null)
  const [showAddCategory, setShowAddCategory] = useState(false)

  const [toolName, setToolName] = useState('')
  const [toolUrl, setToolUrl] = useState('')
  const [toolDesc, setToolDesc] = useState('')
  const [toolCatId, setToolCatId] = useState<string>(library.categories[0]?.id ?? '')
  const [toolFavicon, setToolFavicon] = useState<string | null>(null)

  const [catName, setCatName] = useState('')
  const [catColor, setCatColor] = useState<string>(GROUP_COLORS[2])

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const activeTab = tabs.find((t) => t.active) ?? null
  const canSaveActiveTab = Boolean(activeTab && isAllowedRemoteUrl(activeTab.url))

  const categoryMap = new Map(library.categories.map((c) => [c.id, c]))

  const openSaveCurrentTabForm = (): void => {
    if (!activeTab || !isAllowedRemoteUrl(activeTab.url)) return
    setEditingToolId(null)
    setToolName(activeTab.title || activeTab.url)
    setToolUrl(activeTab.url)
    setToolDesc('')
    setToolFavicon(activeTab.favicon)
    setToolCatId(
      selectedCategoryId !== 'all' ? selectedCategoryId : (library.categories[0]?.id ?? '')
    )
    setShowAddForm(true)
  }

  const openManualAddForm = (): void => {
    setEditingToolId(null)
    setToolName('')
    setToolUrl('')
    setToolDesc('')
    setToolFavicon(null)
    setToolCatId(
      selectedCategoryId !== 'all' ? selectedCategoryId : (library.categories[0]?.id ?? '')
    )
    setShowAddForm(true)
  }

  const openEditForm = (item: ToolItem): void => {
    setEditingToolId(item.id)
    setToolName(item.name)
    setToolUrl(item.url)
    setToolDesc(item.description)
    setToolFavicon(item.favicon)
    setToolCatId(item.categoryId)
    setShowAddForm(true)
  }

  const handleSaveTool = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (editingToolId) {
      const ok = await updateTool({
        toolId: editingToolId,
        name: toolName,
        url: toolUrl,
        description: toolDesc,
        categoryId: toolCatId
      })
      if (ok) {
        setShowAddForm(false)
        setEditingToolId(null)
      }
      return
    }

    const ok = await addTool({
      name: toolName,
      url: toolUrl,
      description: toolDesc,
      categoryId: toolCatId || (library.categories[0]?.id ?? ''),
      favicon: toolFavicon
    })
    if (ok) {
      setShowAddForm(false)
    }
  }

  const handleCreateCategory = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const ok = await addToolCategory(catName, catColor)
    if (ok) {
      setCatName('')
      setShowAddCategory(false)
    }
  }

  const handleExport = (): void => {
    const json = exportToolsJson()
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'nexo-herramientas.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const text = await file.text()
    await importToolsJson(text)
  }

  const normalizedQuery = query.trim().toLowerCase()
  const filteredItems = library.items.filter((item) => {
    if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) {
      return false
    }
    if (!normalizedQuery) return true
    return (
      item.name.toLowerCase().includes(normalizedQuery) ||
      item.url.toLowerCase().includes(normalizedQuery) ||
      item.description.toLowerCase().includes(normalizedQuery)
    )
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Acciones principales */}
      <div className="space-y-2 border-b border-[#e2e5ec] px-2.5 py-2 dark:border-[#242936]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canSaveActiveTab}
            onClick={openSaveCurrentTabForm}
            title={
              canSaveActiveTab
                ? 'Guardar la pestaña actual en tu biblioteca de Herramientas'
                : 'Abre una página http(s) para guardarla como herramienta'
            }
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Guardar pestaña</span>
          </button>

          <button
            type="button"
            onClick={openManualAddForm}
            title="Añadir herramienta manualmente"
            className="inline-flex items-center justify-center rounded-lg border border-[#d6dbe5] bg-white p-1.5 text-[#334155] hover:bg-[#f1f5f9] dark:border-[#2e3545] dark:bg-[#191e29] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            <Plus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleExport}
            title="Exportar biblioteca en JSON (compatible con Nexo Desktop)"
            className="inline-flex items-center justify-center rounded-lg border border-[#d6dbe5] bg-white p-1.5 text-[#334155] hover:bg-[#f1f5f9] dark:border-[#2e3545] dark:bg-[#191e29] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Importar herramientas desde archivo JSON de Nexo"
            className="inline-flex items-center justify-center rounded-lg border border-[#d6dbe5] bg-white p-1.5 text-[#334155] hover:bg-[#f1f5f9] dark:border-[#2e3545] dark:bg-[#191e29] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            <Upload className="h-4 w-4" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportChange(e)}
            className="hidden"
          />
        </div>

        {/* Buscador */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748b]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar herramientas por nombre o URL..."
            className="w-full rounded-lg border border-[#d6dbe5] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#161a24] dark:text-[#f3f4f6]"
          />
        </div>

        {/* Chips de categorías (arrastrables para reordenar) */}
        <div className="flex select-none flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
              selectedCategoryId === 'all'
                ? 'bg-[#2563eb] text-white shadow-2xs'
                : 'bg-black/[0.045] text-[#475569] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:text-[#cbd5e1]'
            }`}
          >
            Todas ({library.items.length})
          </button>

          {library.categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id
            const count = library.items.filter((i) => i.categoryId === cat.id).length
            const isDraggingCat = draggingCatId === cat.id
            const catDropPos = catDropTarget?.catId === cat.id ? catDropTarget.position : null

            return (
              <div
                key={cat.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData(CATEGORY_DRAG_MIME, cat.id)
                  setDraggingCatId(cat.id)
                }}
                onDragEnd={() => {
                  setDraggingCatId(null)
                  setCatDropTarget(null)
                }}
                onDragOver={(e) => {
                  if (!draggingCatId || draggingCatId === cat.id) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  const rect = e.currentTarget.getBoundingClientRect()
                  const midX = rect.left + rect.width / 2
                  setCatDropTarget({
                    catId: cat.id,
                    position: e.clientX < midX ? 'before' : 'after'
                  })
                }}
                onDragLeave={() => {
                  if (catDropTarget?.catId === cat.id) setCatDropTarget(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const draggedId = e.dataTransfer.getData(CATEGORY_DRAG_MIME) || draggingCatId
                  const pos: DropPosition = catDropPos ?? 'after'
                  setDraggingCatId(null)
                  setCatDropTarget(null)
                  if (draggedId && draggedId !== cat.id) {
                    void reorderToolCategory(draggedId, cat.id, pos)
                  }
                }}
                title={`${cat.name} (${count}) · Arrastra para cambiar el orden`}
                className={`group relative inline-flex cursor-grab items-center rounded-lg text-[11px] transition-all active:cursor-grabbing ${
                  isSelected
                    ? 'bg-white font-semibold text-[#1d4ed8] shadow-2xs ring-1 ring-[#2563eb]/35 dark:bg-[#1e2638] dark:text-[#93c5fd] dark:ring-[#3b82f6]/50'
                    : 'bg-black/[0.045] text-[#475569] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:text-[#cbd5e1] dark:hover:bg-white/[0.11]'
                } ${isDraggingCat ? 'opacity-40' : ''}`}
              >
                {catDropPos === 'before' && (
                  <span className="pointer-events-none absolute top-0.5 bottom-0.5 -left-1 w-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                )}
                {catDropPos === 'after' && (
                  <span className="pointer-events-none absolute top-0.5 -right-1 bottom-0.5 w-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                )}

                <button
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className="inline-flex items-center gap-1 px-2 py-1"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="max-w-[95px] truncate">{cat.name}</span>
                  <span className="text-[10px] opacity-65">{count}</span>
                </button>
                {library.categories.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedCategoryId === cat.id) setSelectedCategoryId('all')
                      void deleteToolCategory(cat.id)
                    }}
                    title={`Eliminar categoría ${cat.name}`}
                    className="mr-1 hidden rounded p-0.5 hover:bg-rose-500/20 hover:text-rose-600 group-hover:inline-flex"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )
          })}

          <button
            type="button"
            onClick={() => setShowAddCategory((prev) => !prev)}
            title="Crear nueva categoría"
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-dashed border-[#cbd5e1] text-[#64748b] transition-colors hover:border-[#2563eb] hover:bg-white hover:text-[#2563eb] dark:border-[#334155] dark:text-[#94a3b8] dark:hover:bg-[#1e2433]"
          >
            <FolderPlus className="h-3 w-3" />
          </button>
        </div>

        {/* Formulario inline de nueva categoría */}
        {showAddCategory && (
          <form
            onSubmit={(e) => void handleCreateCategory(e)}
            className="space-y-2 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] p-2 dark:border-[#2a303d] dark:bg-[#111318]"
          >
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Nueva categoría (ej. Finanzas, Mapas...)"
              maxLength={40}
              autoFocus
              className="w-full rounded-md border border-[#d6dbe5] bg-white px-2 py-1 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#191e29] dark:text-[#f3f4f6]"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                {GROUP_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setCatColor(hex)}
                    className={`h-4 w-4 rounded-full ${
                      catColor === hex ? 'ring-2 ring-[#2563eb] ring-offset-1' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setShowAddCategory(false)}
                  className="rounded px-2 py-1 text-xs text-[#64748b]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded bg-[#2563eb] px-2 py-1 text-xs font-medium text-white"
                >
                  <Check className="h-3 w-3" />
                  <span>Añadir</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Formulario inline para guardar / editar herramienta */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleSaveTool(e)}
          className="mx-2.5 mt-2 space-y-2 rounded-xl border border-[#2563eb]/30 bg-white p-2.5 shadow-xs dark:border-[#3b82f6]/30 dark:bg-[#161a24]"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#111827] dark:text-[#f3f4f6]">
            <span>{editingToolId ? 'Editar herramienta' : 'Guardar en Herramientas'}</span>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded p-0.5 text-[#64748b] hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={toolName}
            onChange={(e) => setToolName(e.target.value)}
            placeholder="Nombre de la herramienta"
            required
            maxLength={120}
            className="w-full rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2.5 py-1.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />

          <input
            type="text"
            value={toolUrl}
            onChange={(e) => setToolUrl(e.target.value)}
            placeholder="https://..."
            required
            className="w-full rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2.5 py-1.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />

          <div className="flex flex-wrap items-center gap-1">
            {library.categories.map((cat) => {
              const active = toolCatId === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setToolCatId(cat.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#2563eb]/12 text-[#1d4ed8] ring-1 ring-[#2563eb]/35 dark:bg-[#3b82f6]/20 dark:text-[#93c5fd]'
                      : 'bg-black/[0.04] text-[#475569] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:text-[#cbd5e1]'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{cat.name}</span>
                </button>
              )
            })}
          </div>

          <input
            type="text"
            value={toolDesc}
            onChange={(e) => setToolDesc(e.target.value)}
            placeholder="Nota o descripción corta (opcional)"
            maxLength={300}
            className="w-full rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2.5 py-1.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />

          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-md px-2.5 py-1 text-xs text-[#64748b] hover:bg-black/5"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3 py-1 text-xs font-medium text-white hover:bg-[#1d4ed8]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{editingToolId ? 'Guardar cambios' : 'Guardar'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Lista de herramientas */}
      <div className="nexo-scrollbar flex-1 select-none space-y-1.5 overflow-y-auto px-2.5 py-2.5">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#d6dbe5] px-4 py-8 text-center dark:border-[#2a303d]">
            <Wrench className="mb-2 h-6 w-6 text-[#94a3b8]" />
            <p className="text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
              {library.items.length === 0
                ? 'Tu biblioteca de Herramientas está vacía'
                : 'No hay herramientas que coincidan con tu búsqueda'}
            </p>
            <p className="mt-1 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
              Guarda sitios frecuentes sin consumir memoria en segundo plano o importa tu JSON de Nexo.
            </p>
          </div>
        ) : (
          <>
            {filteredItems.map((item, idx) => {
              const cat = categoryMap.get(item.categoryId)
              const isSelected = selectedToolId === item.id
              const isDragging = draggingToolId === item.id
              const dropPos = dropTarget?.toolId === item.id ? dropTarget.position : null
              const prevItem = idx > 0 ? filteredItems[idx - 1] : null
              const nextItem = idx < filteredItems.length - 1 ? filteredItems[idx + 1] : null

              const handleDragStart = (event: DragEvent<HTMLDivElement>): void => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData(TOOL_DRAG_MIME, item.id)
                event.dataTransfer.setData('text/plain', item.id)
                setDraggingToolId(item.id)
              }

              const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
                if (!draggingToolId || draggingToolId === item.id) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                const rect = event.currentTarget.getBoundingClientRect()
                const midY = rect.top + rect.height / 2
                const pos: DropPosition = event.clientY < midY ? 'before' : 'after'
                setDropTarget({ toolId: item.id, position: pos })
              }

              const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
                event.preventDefault()
                const draggedId =
                  event.dataTransfer.getData(TOOL_DRAG_MIME) ||
                  event.dataTransfer.getData('text/plain') ||
                  draggingToolId
                const pos: DropPosition = dropPos ?? 'after'
                setDraggingToolId(null)
                setDropTarget(null)
                if (draggedId && draggedId !== item.id) {
                  void reorderTool(draggedId, item.id, pos)
                }
              }

              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={handleDragStart}
                  onDragEnd={() => {
                    setDraggingToolId(null)
                    setDropTarget(null)
                  }}
                  onDragOver={handleDragOver}
                  onDragLeave={() => {
                    if (dropTarget?.toolId === item.id) setDropTarget(null)
                  }}
                  onDrop={handleDrop}
                  onClick={() =>
                    setSelectedToolId((prev) => (prev === item.id ? null : item.id))
                  }
                  onDoubleClick={() => void newTab(item.url)}
                  title="Clic para seleccionar · Doble clic o botón Abrir para ir al sitio · Arrastra para reordenar"
                  className={`group relative cursor-grab rounded-xl border p-2 transition-all active:cursor-grabbing ${
                    isSelected
                      ? 'border-[#2563eb]/45 bg-[#f8fbff] shadow-2xs dark:border-[#3b82f6]/50 dark:bg-[#192133]'
                      : 'border-[#e2e5ec] bg-white hover:border-[#cbd5e1] dark:border-[#242936] dark:bg-[#161a24] dark:hover:border-[#334155]'
                  } ${isDragging ? 'opacity-40' : ''}`}
                >
                  {dropPos === 'before' && (
                    <div className="pointer-events-none absolute -top-1 right-2 left-2 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                  )}
                  {dropPos === 'after' && (
                    <div className="pointer-events-none absolute right-2 -bottom-1 left-2 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                  )}

                  <div className="flex items-start gap-1.5">
                    <GripVertical
                      className="mt-1.5 h-3.5 w-3.5 shrink-0 text-[#94a3b8] opacity-40 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />

                    <ToolFavicon
                      favicon={item.favicon}
                      name={item.name}
                      accentColor={cat?.color}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-medium text-[#0f172a] dark:text-[#f3f4f6]">
                          {item.name}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            void newTab(item.url)
                          }}
                          title={`Abrir ${item.name} en nueva pestaña`}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-all ${
                            isSelected
                              ? 'bg-[#2563eb] text-white hover:bg-[#1d4ed8]'
                              : 'bg-[#2563eb]/10 text-[#1d4ed8] opacity-0 hover:bg-[#2563eb]/20 group-hover:opacity-100 dark:bg-[#3b82f6]/20 dark:text-[#93c5fd]'
                          }`}
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Abrir</span>
                        </button>
                      </div>

                      {item.description && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-1 flex items-center gap-1.5">
                        {cat && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-black/[0.045] px-1.5 py-0.5 text-[10px] font-medium text-[#475569] dark:bg-white/[0.08] dark:text-[#cbd5e1]">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: cat.color }}
                            />
                            {cat.name}
                          </span>
                        )}
                        <span className="truncate text-[10px] text-[#94a3b8]">{item.url}</span>
                      </div>
                    </div>
                  </div>

                  {/* Barra de acciones al seleccionar la tarjeta (sin abrir por error) */}
                  {isSelected && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-2 flex items-center justify-between gap-1 border-t border-[#e2e5ec]/80 pt-1.5 dark:border-[#2a3142]"
                    >
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={!prevItem}
                          onClick={() => {
                            if (prevItem) void reorderTool(item.id, prevItem.id, 'before')
                          }}
                          title="Subir posición"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-[#475569] hover:bg-black/5 disabled:opacity-35 dark:text-[#cbd5e1] dark:hover:bg-white/10"
                        >
                          <ArrowUp className="h-3 w-3" />
                          <span>Subir</span>
                        </button>
                        <button
                          type="button"
                          disabled={!nextItem}
                          onClick={() => {
                            if (nextItem) void reorderTool(item.id, nextItem.id, 'after')
                          }}
                          title="Bajar posición"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-[#475569] hover:bg-black/5 disabled:opacity-35 dark:text-[#cbd5e1] dark:hover:bg-white/10"
                        >
                          <ArrowDown className="h-3 w-3" />
                          <span>Bajar</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          title="Editar herramienta"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-[#475569] hover:bg-black/5 hover:text-[#111827] dark:text-[#cbd5e1] dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedToolId(null)
                            void removeTool(item.id)
                          }}
                          title="Eliminar herramienta"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-rose-600 hover:bg-rose-500/15 dark:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Quitar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}

            <p className="pt-1 text-center text-[10px] text-[#94a3b8]">
              Arrastra para ordenar · Doble clic o botón <strong>Abrir</strong> para abrir
            </p>
          </>
        )}
      </div>
    </div>
  )
}
