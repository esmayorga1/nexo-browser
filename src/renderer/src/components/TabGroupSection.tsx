import { useState, type DragEvent, type FormEvent, type JSX } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Ungroup,
  X
} from 'lucide-react'
import { GROUP_COLORS } from '@shared/constants'
import type {
  DeleteTabGroupPayload,
  TabGroupActionResult,
  TabGroupState,
  TabState,
  UpdateTabGroupPayload
} from '@shared/types'
import {
  NEXO_TAB_DRAG_MIME,
  TabItem,
  type TabDropPosition
} from '@renderer/components/TabItem'

interface TabGroupSectionProps {
  group: TabGroupState
  tabs: TabState[]
  activeTabId: string | null
  draggingTabId: string | null
  canFocusOnly: boolean
  onActivateTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onTogglePinTab: (tabId: string) => void
  onCreateTabInGroup: (groupId: string) => void
  onToggleCollapse: (groupId: string) => void
  onHideGroup: (groupId: string) => void
  onFocusOnlyGroup: (groupId: string) => void
  onUpdateGroup: (payload: UpdateTabGroupPayload) => Promise<TabGroupActionResult>
  onDeleteGroup: (payload: DeleteTabGroupPayload) => Promise<TabGroupActionResult>
  onDragStartTab: (tabId: string) => void
  onDragEndTab: () => void
  onDropOnTab: (
    draggedTabId: string,
    targetTab: TabState,
    position: TabDropPosition
  ) => void
  onDropIntoGroup: (draggedTabId: string, groupId: string) => void
}

export function TabGroupSection({
  group,
  tabs,
  activeTabId,
  draggingTabId,
  canFocusOnly,
  onActivateTab,
  onCloseTab,
  onTogglePinTab,
  onCreateTabInGroup,
  onToggleCollapse,
  onHideGroup,
  onFocusOnlyGroup,
  onUpdateGroup,
  onDeleteGroup,
  onDragStartTab,
  onDragEndTab,
  onDropOnTab,
  onDropIntoGroup
}: TabGroupSectionProps): JSX.Element {
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false)
  const [editName, setEditName] = useState<string>(group.name)
  const [editColor, setEditColor] = useState<string>(group.color)
  const [editError, setEditError] = useState<string | null>(null)
  const [isDropOver, setIsDropOver] = useState<boolean>(false)

  const handleOpenEdit = (): void => {
    setIsMenuOpen(false)
    setEditName(group.name)
    setEditColor(group.color)
    setEditError(null)
    setIsEditing(true)
  }

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = editName.trim()
    if (!trimmed) {
      setEditError('Escribe un nombre para la colección.')
      return
    }
    const result = await onUpdateGroup({
      groupId: group.id,
      name: trimmed,
      color: editColor
    })
    if (result.ok) {
      setIsEditing(false)
      setEditError(null)
    } else {
      setEditError(result.error ?? 'No se pudo actualizar la colección.')
    }
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!draggingTabId) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    if (!isDropOver) {
      setIsDropOver(true)
    }
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    const related = event.relatedTarget as Node | null
    if (!related || !event.currentTarget.contains(related)) {
      setIsDropOver(false)
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    setIsDropOver(false)
    const draggedId =
      event.dataTransfer.getData(NEXO_TAB_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain') ||
      draggingTabId

    if (draggedId) {
      onDropIntoGroup(draggedId, group.id)
    }
    onDragEndTab()
  }

  const hasActiveChild = tabs.some((tab) => tab.id === activeTabId)
  const isExpanded = !group.isCollapsed

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={
        isDropOver
          ? {
              borderColor: group.color,
              backgroundColor: `${group.color}12`
            }
          : undefined
      }
      className={[
        'rounded-xl border transition-all duration-150',
        isDropOver
          ? ''
          : isExpanded || isEditing || isMenuOpen
            ? 'border-[#e4e8f1] bg-[#ffffff] shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#252c3b] dark:bg-[#1a1f2c]/90 dark:shadow-none'
            : hasActiveChild
              ? 'border-[#d6e0f5] bg-[#f4f7ff] dark:border-[#2d3b59] dark:bg-[#1b2234]'
              : 'border-transparent bg-[#eff2f8]/70 hover:border-[#dfe4ee] hover:bg-[#ffffff] dark:bg-[#1a1f2c]/55 dark:hover:border-[#2a3142] dark:hover:bg-[#1e2433]'
      ].join(' ')}
    >
      {/* Encabezado de la colección */}
      <div className="group/header flex h-9 items-center gap-1 px-2">
        <button
          type="button"
          onClick={() => onToggleCollapse(group.id)}
          aria-expanded={isExpanded}
          aria-label={`${isExpanded ? 'Contraer' : 'Expandir'} colección ${group.name}`}
          title={isExpanded ? 'Contraer colección' : 'Expandir colección'}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline-none"
        >
          {isExpanded ? (
            <ChevronDown
              className="h-3.5 w-3.5 shrink-0 text-[#64748b] dark:text-[#94a3b8]"
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="h-3.5 w-3.5 shrink-0 text-[#64748b] dark:text-[#94a3b8]"
              aria-hidden="true"
            />
          )}

          <span
            aria-hidden="true"
            style={{
              backgroundColor: group.color,
              boxShadow: `0 0 0 3px ${group.color}22`
            }}
            className="h-2.5 w-2.5 shrink-0 rounded-full"
          />

          <span
            className={[
              'min-w-0 flex-1 truncate text-[12.5px] font-semibold tracking-[-0.01em]',
              hasActiveChild
                ? 'text-[#0f172a] dark:text-[#f8fafc]'
                : 'text-[#334155] dark:text-[#cbd5e1]'
            ].join(' ')}
          >
            {group.name}
          </span>
        </button>

        {/* Contador (se oculta suavemente cuando se muestran los controles en hover) */}
        <span
          className={[
            'shrink-0 rounded-full bg-[#e8edf5] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748b] transition-opacity duration-150 dark:bg-[#272f40] dark:text-[#94a3b8]',
            isEditing || isMenuOpen
              ? 'hidden'
              : 'group-hover/header:hidden group-focus-within/header:hidden'
          ].join(' ')}
        >
          {tabs.length}
        </span>

        {/* Acciones rápidas limpias: + pestaña, ocultar colección, más opciones */}
        <div
          className={[
            'shrink-0 items-center gap-0.5',
            isEditing || isMenuOpen
              ? 'flex'
              : 'hidden group-hover/header:flex group-focus-within/header:flex'
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => onCreateTabInGroup(group.id)}
            aria-label={`Nueva pestaña en ${group.name}`}
            title="Nueva pestaña en esta colección"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e6eaf3] hover:text-[#0f172a] dark:text-[#94a3b8] dark:hover:bg-[#2a3245] dark:hover:text-[#f8fafc]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMenuOpen(false)
              setIsEditing(false)
              onHideGroup(group.id)
            }}
            aria-label={`Ocultar colección ${group.name}`}
            title="Ocultar colección temporalmente (sin cerrar sus pestañas)"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e6eaf3] hover:text-[#2563eb] dark:text-[#94a3b8] dark:hover:bg-[#2a3245] dark:hover:text-[#60a5fa]"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsEditing(false)
              setIsMenuOpen((prev) => !prev)
            }}
            aria-label={`Más opciones para ${group.name}`}
            aria-expanded={isMenuOpen}
            title="Más opciones de colección"
            className={[
              'flex h-6 w-6 items-center justify-center rounded-md transition-colors',
              isMenuOpen
                ? 'bg-[#e6eaf3] text-[#0f172a] dark:bg-[#2a3245] dark:text-[#f8fafc]'
                : 'text-[#64748b] hover:bg-[#e6eaf3] hover:text-[#0f172a] dark:text-[#94a3b8] dark:hover:bg-[#2a3245] dark:hover:text-[#f8fafc]'
            ].join(' ')}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Menú compacto de opciones de la colección */}
      {isMenuOpen && (
        <div className="mx-1.5 mb-1.5 space-y-0.5 rounded-lg border border-[#e4e8f1] bg-[#f8f9fc] p-1 dark:border-[#2a3142] dark:bg-[#141824]">
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
              Colección
            </span>
            <button
              type="button"
              onClick={() => setIsMenuOpen(false)}
              aria-label="Cerrar menú de colección"
              className="rounded p-0.5 text-[#64748b] hover:bg-[#e5e9f2] dark:text-[#94a3b8] dark:hover:bg-[#252c3d]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          {canFocusOnly && (
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false)
                onFocusOnlyGroup(group.id)
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium text-[#1d4ed8] transition-colors hover:bg-[#eaf0ff] dark:text-[#93c5fd] dark:hover:bg-[#2563eb]/20"
            >
              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Mostrar solo esta colección</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenEdit}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium text-[#334155] transition-colors hover:bg-[#e9edf5] dark:text-[#cbd5e1] dark:hover:bg-[#232939]"
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Renombrar y cambiar color</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMenuOpen(false)
              void onDeleteGroup({ groupId: group.id, closeTabs: false })
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium text-[#334155] transition-colors hover:bg-[#e9edf5] dark:text-[#cbd5e1] dark:hover:bg-[#232939]"
          >
            <Ungroup className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Desagrupar (mantener pestañas)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMenuOpen(false)
              void onDeleteGroup({ groupId: group.id, closeTabs: true })
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Cerrar colección y pestañas</span>
          </button>
        </div>
      )}

      {/* Editor inline de nombre y color */}
      {isEditing && (
        <form
          onSubmit={(event) => void handleSaveEdit(event)}
          className="mx-1.5 mb-1.5 space-y-2 rounded-lg border border-[#e4e8f1] bg-[#f8f9fc] p-2 dark:border-[#2a3142] dark:bg-[#141824]"
        >
          <input
            type="text"
            maxLength={32}
            value={editName}
            onChange={(event) => {
              setEditName(event.target.value)
              if (editError) setEditError(null)
            }}
            placeholder="Nombre de la colección..."
            aria-label="Nuevo nombre de la colección"
            autoFocus
            className="h-7 w-full rounded-md border border-[#dde2ec] bg-[#ffffff] px-2 text-xs text-[#0f172a] outline-none focus:border-[#2563eb] dark:border-[#2c3447] dark:bg-[#1b202e] dark:text-[#f8fafc] dark:focus:border-[#3b82f6]"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {GROUP_COLORS.map((swatch) => {
              const selected = editColor.toLowerCase() === swatch.toLowerCase()
              return (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setEditColor(swatch)}
                  aria-label={`Color ${swatch}`}
                  aria-pressed={selected}
                  style={{ backgroundColor: swatch }}
                  className={[
                    'flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110',
                    selected
                      ? 'ring-2 ring-[#0f172a] ring-offset-1 dark:ring-[#f8fafc] dark:ring-offset-[#141824]'
                      : ''
                  ].join(' ')}
                >
                  {selected && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                </button>
              )
            })}
          </div>

          {editError && (
            <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              {editError}
            </p>
          )}

          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="rounded-md px-2 py-1 text-[11px] font-medium text-[#64748b] hover:bg-[#e5e9f2] dark:text-[#94a3b8] dark:hover:bg-[#252c3d]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
            >
              Guardar
            </button>
          </div>
        </form>
      )}

      {/* Pestañas dentro de la colección */}
      {isExpanded && (
        <div
          style={{ borderLeftColor: `${group.color}70` }}
          className="mx-2 mb-2 ml-3 space-y-0.5 border-l-2 pl-1.5"
        >
          {tabs.length > 0 ? (
            tabs.map((tab) => (
              <TabItem
                key={tab.id}
                tab={tab}
                isActive={tab.id === activeTabId}
                draggingTabId={draggingTabId}
                onActivate={onActivateTab}
                onClose={onCloseTab}
                onTogglePin={onTogglePinTab}
                onDragStartTab={onDragStartTab}
                onDragEndTab={onDragEndTab}
                onDropOnTab={onDropOnTab}
              />
            ))
          ) : (
            <div className="px-2 py-1.5 text-[11px] text-[#94a3b8] dark:text-[#64748b]">
              Arrastra pestañas aquí o pulsa +
            </div>
          )}
        </div>
      )}
    </div>
  )
}
