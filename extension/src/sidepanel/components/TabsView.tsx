import {
  useEffect,
  useState,
  type DragEvent,
  type FormEvent,
  type JSX,
  type MouseEvent as ReactMouseEvent
} from 'react'
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Focus,
  FolderPlus,
  Globe,
  GripVertical,
  Moon,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Trash2,
  Ungroup,
  Volume2,
  X
} from 'lucide-react'
import { isAllowedRemoteUrl } from '@shared/url'
import {
  CHROME_GROUP_COLORS,
  CHROME_GROUP_COLOR_HEX,
  type ChromeGroupColor,
  type LiveChromeGroup,
  type LiveChromeTab
} from '../../types/extension'
import {
  countBackupTabs,
  hasRecoverableSessionMismatch
} from '../../services/fullBackup'
import { isTabEligibleForDiscard } from '../../services/workspacesAndCollections'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'

const DRAG_MIME = 'application/x-nexo-ext-tab-id'

type DropPosition = 'before' | 'after'

interface ContextMenuState {
  tab: LiveChromeTab
  x: number
  y: number
}

function extractDraggedTabId(event: DragEvent<HTMLElement>, fallbackId: number | null): number | null {
  const raw = event.dataTransfer.getData(DRAG_MIME) || event.dataTransfer.getData('text/plain')
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isNaN(parsed)) {
    return parsed
  }
  return fallbackId
}

function TabRow({
  tab,
  groups,
  inGroup,
  isDraggingAny,
  isBeingDragged,
  onDragStartTab,
  onDragEndTab,
  onDropOnTab,
  onOpenContextMenu
}: {
  tab: LiveChromeTab
  groups: readonly LiveChromeGroup[]
  inGroup: boolean
  isDraggingAny: boolean
  isBeingDragged: boolean
  onDragStartTab: (tabId: number) => void
  onDragEndTab: () => void
  onDropOnTab: (draggedId: number, targetTab: LiveChromeTab, position: DropPosition) => void
  onOpenContextMenu: (tab: LiveChromeTab, event: ReactMouseEvent<HTMLElement>) => void
}): JSX.Element {
  const activateTab = useNexoExtensionStore((s) => s.activateTab)
  const closeTab = useNexoExtensionStore((s) => s.closeTab)
  const togglePinTab = useNexoExtensionStore((s) => s.togglePinTab)
  const discardTab = useNexoExtensionStore((s) => s.discardTab)
  const addTabToCollection = useNexoExtensionStore((s) => s.addTabToCollection)
  const removeTabFromCollection = useNexoExtensionStore((s) => s.removeTabFromCollection)

  const [dropPos, setDropPos] = useState<DropPosition | null>(null)
  const canDiscard = isTabEligibleForDiscard(tab)

  const handleDragStart = (event: DragEvent<HTMLDivElement>): void => {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(DRAG_MIME, String(tab.id))
    event.dataTransfer.setData('text/plain', String(tab.id))
    onDragStartTab(tab.id)
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!isDraggingAny || isBeingDragged) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const midY = rect.top + rect.height / 2
    setDropPos(event.clientY < midY ? 'before' : 'after')
  }

  const handleDragLeave = (): void => {
    setDropPos(null)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    const pos = dropPos ?? 'after'
    setDropPos(null)
    const draggedId = extractDraggedTabId(event, null)
    if (draggedId !== null && draggedId !== tab.id) {
      onDropOnTab(draggedId, tab, pos)
    }
  }

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      onDragEnd={() => {
        setDropPos(null)
        onDragEndTab()
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onContextMenu={(e) => {
        e.preventDefault()
        onOpenContextMenu(tab, e)
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault()
          void closeTab(tab.id)
        }
      }}
      className={`group relative flex cursor-grab items-center gap-1 rounded-lg px-1.5 py-1.5 text-xs transition-colors active:cursor-grabbing ${
        tab.active
          ? 'bg-[#2563eb]/12 font-medium text-[#111827] ring-1 ring-[#2563eb]/25 dark:bg-[#3b82f6]/20 dark:text-[#f8fafc] dark:ring-[#3b82f6]/40'
          : 'text-[#334155] hover:bg-[#eef2f7] dark:text-[#cbd5e1] dark:hover:bg-[#1e2433]'
      } ${tab.discarded ? 'opacity-65' : ''} ${isBeingDragged ? 'opacity-40' : ''}`}
    >
      {dropPos === 'before' && (
        <div className="pointer-events-none absolute -top-0.5 right-1 left-1 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
      )}
      {dropPos === 'after' && (
        <div className="pointer-events-none absolute right-1 -bottom-0.5 left-1 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
      )}

      <GripVertical
        className="h-3.5 w-3.5 shrink-0 text-[#94a3b8] opacity-35 transition-opacity group-hover:opacity-100"
        aria-hidden="true"
      />

      <button
        type="button"
        onClick={() => void activateTab(tab.id)}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        title={`${tab.title}\n${tab.url}\n(Arrastra para mover a una colección o reordenar · Clic derecho para más opciones)`}
      >
        {tab.favicon ? (
          <img
            src={tab.favicon}
            alt=""
            draggable={false}
            className="h-4 w-4 shrink-0 rounded-sm object-contain"
            loading="lazy"
          />
        ) : (
          <Globe className="h-3.5 w-3.5 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
        )}
        <span className="min-w-0 flex-1 truncate">{tab.title}</span>
        {tab.audible && (
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
        )}
        {tab.discarded && (
          <span
            title="Pestaña suspendida (ahorro de RAM)"
            className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300"
          >
            ZZZ
          </span>
        )}
      </button>

      <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
        {!tab.pinned && !inGroup && groups.length > 0 && (
          <select
            aria-label="Mover pestaña a colección"
            defaultValue=""
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              const id = Number.parseInt(e.target.value, 10)
              if (!Number.isNaN(id)) {
                void addTabToCollection(tab.id, id)
              }
              e.target.value = ''
            }}
            title="Mover a colección"
            className="h-5 max-w-[74px] rounded border border-[#d6dbe5] bg-white px-1 text-[10px] text-[#334155] dark:border-[#2e3545] dark:bg-[#161a24] dark:text-[#cbd5e1]"
          >
            <option value="" disabled>
              + Col...
            </option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title || 'Colección'}
              </option>
            ))}
          </select>
        )}

        {inGroup && (
          <button
            type="button"
            onClick={() => void removeTabFromCollection(tab.id)}
            title="Sacar de esta colección"
            className="rounded p-1 text-[#64748b] hover:bg-black/5 hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Ungroup className="h-3 w-3" />
          </button>
        )}

        {canDiscard && (
          <button
            type="button"
            onClick={() => void discardTab(tab.id)}
            title="Suspender pestaña para liberar RAM"
            className="rounded p-1 text-[#64748b] hover:bg-emerald-500/15 hover:text-emerald-700 dark:text-[#94a3b8] dark:hover:text-emerald-300"
          >
            <Moon className="h-3 w-3" />
          </button>
        )}

        <button
          type="button"
          onClick={() => void togglePinTab(tab.id, tab.pinned)}
          title={tab.pinned ? 'Desfijar pestaña' : 'Fijar pestaña'}
          className="rounded p-1 text-[#64748b] hover:bg-black/5 hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-white/10 dark:hover:text-white"
        >
          {tab.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
        </button>

        <button
          type="button"
          onClick={() => void closeTab(tab.id)}
          title="Cerrar pestaña"
          className="rounded p-1 text-[#64748b] hover:bg-rose-500/15 hover:text-rose-600 dark:text-[#94a3b8] dark:hover:text-rose-400"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  )
}

export function TabsView(): JSX.Element {
  const tabs = useNexoExtensionStore((s) => s.tabs)
  const groups = useNexoExtensionStore((s) => s.groups)
  const activeWorkspaceId = useNexoExtensionStore((s) => s.persisted.activeWorkspaceId)
  const allHiddenCollections = useNexoExtensionStore((s) => s.persisted.hiddenCollections)
  const lastSessionBackup = useNexoExtensionStore((s) => s.persisted.lastSessionBackup)
  const isSessionBannerDismissed = useNexoExtensionStore((s) => s.isSessionBannerDismissed)
  const toolCategories = useNexoExtensionStore((s) => s.persisted.tools.categories)

  const restoreLastSessionBackup = useNexoExtensionStore((s) => s.restoreLastSessionBackup)
  const dismissSessionBanner = useNexoExtensionStore((s) => s.dismissSessionBanner)

  const newTab = useNexoExtensionStore((s) => s.newTab)
  const duplicateTab = useNexoExtensionStore((s) => s.duplicateTab)
  const closeTab = useNexoExtensionStore((s) => s.closeTab)
  const togglePinTab = useNexoExtensionStore((s) => s.togglePinTab)
  const discardTab = useNexoExtensionStore((s) => s.discardTab)
  const moveTabToGroup = useNexoExtensionStore((s) => s.moveTabToGroup)
  const reorderTabRelative = useNexoExtensionStore((s) => s.reorderTabRelative)
  const createCollection = useNexoExtensionStore((s) => s.createCollectionFromActiveOrNew)
  const createCollectionFromTab = useNexoExtensionStore((s) => s.createCollectionFromTab)
  const newTabInCollection = useNexoExtensionStore((s) => s.newTabInCollection)
  const closeCollectionTabs = useNexoExtensionStore((s) => s.closeCollectionTabs)
  const renameOrRecolorCollection = useNexoExtensionStore((s) => s.renameOrRecolorCollection)
  const ungroupCollection = useNexoExtensionStore((s) => s.ungroupCollection)
  const hideCollection = useNexoExtensionStore((s) => s.hideCollection)
  const focusOnlyCollection = useNexoExtensionStore((s) => s.focusOnlyCollection)
  const restoreHiddenCollection = useNexoExtensionStore((s) => s.restoreHiddenCollection)
  const restoreAllHiddenCollections = useNexoExtensionStore((s) => s.restoreAllHiddenCollections)
  const deleteHiddenCollection = useNexoExtensionStore((s) => s.deleteHiddenCollection)
  const addTool = useNexoExtensionStore((s) => s.addTool)
  const setActiveSection = useNexoExtensionStore((s) => s.setActiveSection)

  const [isCreatingCol, setIsCreatingCol] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [newColColor, setNewColColor] = useState<ChromeGroupColor>('blue')
  const [hiddenTrayOpen, setHiddenTrayOpen] = useState(true)

  // Edición inline de una colección existente
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null)
  const [editGroupName, setEditGroupName] = useState('')
  const [editGroupColor, setEditGroupColor] = useState<ChromeGroupColor>('blue')

  // Estado de Drag & Drop
  const [draggingTabId, setDraggingTabId] = useState<number | null>(null)
  const [dragOverGroupId, setDragOverGroupId] = useState<number | null>(null)
  const [isPinnedDropOver, setIsPinnedDropOver] = useState(false)
  const [isUngroupedDropOver, setIsUngroupedDropOver] = useState(false)

  // Menú contextual de clic derecho sobre pestañas
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)

  useEffect(() => {
    if (!contextMenu) return
    const close = (): void => setContextMenu(null)
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [contextMenu])

  const pinnedTabs = tabs.filter((t) => t.pinned)
  const ungroupedTabs = tabs.filter((t) => !t.pinned && t.groupId < 0)
  const hiddenCollections = allHiddenCollections.filter(
    (c) => c.workspaceId === activeWorkspaceId
  )
  const showSessionRecoveryBanner =
    !isSessionBannerDismissed && hasRecoverableSessionMismatch(tabs, lastSessionBackup)

  const handleCreateCollection = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    await createCollection(newColName.trim() || 'Nueva colección', newColColor)
    setNewColName('')
    setIsCreatingCol(false)
  }

  const startEditGroup = (group: LiveChromeGroup): void => {
    setEditingGroupId(group.id)
    setEditGroupName(group.title)
    setEditGroupColor(group.color)
  }

  const handleSaveEditGroup = async (e: FormEvent, groupId: number): Promise<void> => {
    e.preventDefault()
    await renameOrRecolorCollection(groupId, {
      title: editGroupName.trim() || 'Colección',
      color: editGroupColor
    })
    setEditingGroupId(null)
  }

  const clearDragState = (): void => {
    setDraggingTabId(null)
    setDragOverGroupId(null)
    setIsPinnedDropOver(false)
    setIsUngroupedDropOver(false)
  }

  const handleDropOnTab = (
    draggedId: number,
    targetTab: LiveChromeTab,
    position: DropPosition
  ): void => {
    clearDragState()
    void reorderTabRelative(draggedId, targetTab.id, position)
  }

  const handleDropOnGroup = (event: DragEvent<HTMLElement>, groupId: number): void => {
    event.preventDefault()
    event.stopPropagation()
    const draggedId = extractDraggedTabId(event, draggingTabId)
    clearDragState()
    if (draggedId !== null) {
      void moveTabToGroup(draggedId, groupId, false)
    }
  }

  const handleDropOnPinnedZone = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault()
    const draggedId = extractDraggedTabId(event, draggingTabId)
    clearDragState()
    if (draggedId !== null) {
      void moveTabToGroup(draggedId, null, true)
    }
  }

  const handleDropOnUngroupedZone = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault()
    const draggedId = extractDraggedTabId(event, draggingTabId)
    clearDragState()
    if (draggedId !== null) {
      void moveTabToGroup(draggedId, null, false)
    }
  }

  const handleOpenContextMenu = (tab: LiveChromeTab, event: ReactMouseEvent<HTMLElement>): void => {
    const menuWidth = 210
    const menuHeight = 290
    const x = Math.min(window.innerWidth - menuWidth - 8, Math.max(8, event.clientX))
    const y = Math.min(window.innerHeight - menuHeight - 8, Math.max(8, event.clientY))
    setContextMenu({ tab, x, y })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col select-none">
      {/* Acciones rápidas unificadas y limpias */}
      <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-1.5">
        <button
          type="button"
          onClick={() => void newTab()}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563eb]/[0.09] px-3 text-xs font-medium text-[#1d4ed8] transition-colors hover:bg-[#2563eb]/[0.16] active:scale-[0.99] dark:bg-[#3b82f6]/18 dark:text-[#93c5fd] dark:hover:bg-[#3b82f6]/26"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.2]" />
          <span>Nueva pestaña</span>
        </button>
        <button
          type="button"
          onClick={() => setIsCreatingCol((prev) => !prev)}
          title="Crear colección con la pestaña actual"
          className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors active:scale-[0.99] ${
            isCreatingCol
              ? 'bg-[#2563eb] text-white dark:bg-[#3b82f6]'
              : 'bg-black/[0.045] text-[#475569] hover:bg-black/[0.08] hover:text-[#0f172a] dark:bg-white/[0.06] dark:text-[#cbd5e1] dark:hover:bg-white/[0.11] dark:hover:text-white'
          }`}
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>Colección</span>
        </button>
      </div>

      {isCreatingCol && (
        <form
          onSubmit={(e) => void handleCreateCollection(e)}
          className="mx-2.5 mt-2 space-y-2 rounded-lg border border-[#e2e5ec] bg-white p-2.5 shadow-xs dark:border-[#2a303d] dark:bg-[#161a24]"
        >
          <input
            type="text"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="Nombre de la colección (ej. Proyecto, IA...)"
            maxLength={40}
            autoFocus
            className="w-full select-text rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2.5 py-1.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {CHROME_GROUP_COLORS.map((colorKey) => (
                <button
                  key={colorKey}
                  type="button"
                  onClick={() => setNewColColor(colorKey)}
                  className={`h-4 w-4 rounded-full transition-transform ${
                    newColColor === colorKey
                      ? 'scale-110 ring-2 ring-[#2563eb] ring-offset-1 dark:ring-offset-[#161a24]'
                      : ''
                  }`}
                  style={{ backgroundColor: CHROME_GROUP_COLOR_HEX[colorKey] }}
                  aria-label={`Color ${colorKey}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsCreatingCol(false)}
                className="rounded-md px-2 py-1 text-xs text-[#64748b] hover:bg-black/5 dark:text-[#94a3b8]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1d4ed8]"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Crear</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Banner automático de recuperación de sesión tras reinicio de Chrome */}
      {showSessionRecoveryBanner && lastSessionBackup && (
        <div className="mx-2.5 mt-2 rounded-xl border border-[#2563eb]/30 bg-blue-50/90 p-2.5 text-xs dark:border-[#3b82f6]/35 dark:bg-blue-500/12">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold text-[#1e3a8a] dark:text-[#bfdbfe]">
                Sesión anterior guardada
              </div>
              <div className="mt-0.5 text-[11px] text-[#1d4ed8]/90 dark:text-[#93c5fd]">
                {countBackupTabs(lastSessionBackup)} pestaña(s) de «{lastSessionBackup.workspaceName}» listas para recuperar.
              </div>
            </div>
            <button
              type="button"
              onClick={dismissSessionBanner}
              title="Ocultar aviso"
              className="rounded p-0.5 text-[#1d4ed8]/70 hover:bg-blue-500/15 dark:text-[#93c5fd]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void restoreLastSessionBackup()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1d4ed8]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restaurar sesión</span>
            </button>
            <button
              type="button"
              onClick={dismissSessionBanner}
              className="rounded-lg px-2 py-1 text-[11px] text-[#1d4ed8] hover:bg-blue-500/10 dark:text-[#93c5fd]"
            >
              Ahora no
            </button>
          </div>
        </div>
      )}

      {/* Lista scrollable */}
      <div className="nexo-scrollbar flex-1 space-y-3 overflow-y-auto px-2 py-2.5">
        {/* Zona de Pestañas fijadas (también aparece al arrastrar para fijar fácilmente) */}
        {(pinnedTabs.length > 0 || draggingTabId !== null) && (
          <section
            aria-label="Pestañas fijadas"
            onDragOver={(e) => {
              if (draggingTabId === null) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setIsPinnedDropOver(true)
            }}
            onDragLeave={() => setIsPinnedDropOver(false)}
            onDrop={handleDropOnPinnedZone}
            className={`rounded-xl p-1 transition-colors ${
              isPinnedDropOver
                ? 'bg-[#2563eb]/10 ring-2 ring-[#2563eb]/50 dark:bg-[#3b82f6]/15'
                : ''
            }`}
          >
            <div className="mb-1 flex items-center gap-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
              <Pin className="h-3 w-3" />
              <span>Fijadas ({pinnedTabs.length})</span>
            </div>
            {pinnedTabs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#2563eb]/40 px-2 py-2 text-center text-[11px] text-[#2563eb] dark:text-[#93c5fd]">
                Suelta aquí para fijar la pestaña
              </div>
            ) : (
              <div className="space-y-0.5">
                {pinnedTabs.map((tab) => (
                  <TabRow
                    key={tab.id}
                    tab={tab}
                    groups={groups}
                    inGroup={false}
                    isDraggingAny={draggingTabId !== null}
                    isBeingDragged={draggingTabId === tab.id}
                    onDragStartTab={setDraggingTabId}
                    onDragEndTab={clearDragState}
                    onDropOnTab={handleDropOnTab}
                    onOpenContextMenu={handleOpenContextMenu}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Colecciones activas (Grupos nativos de Chrome con Drag & Drop y edición completa) */}
        {groups.length > 0 && (
          <section aria-label="Colecciones activas" className="space-y-1.5">
            <div className="flex items-center justify-between px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
              <span>Colecciones ({groups.length})</span>
              {draggingTabId !== null && (
                <span className="font-normal normal-case text-[#2563eb] dark:text-[#60a5fa]">
                  Suelta sobre una colección
                </span>
              )}
            </div>

            {groups.map((group) => {
              const groupTabs = tabs.filter((t) => !t.pinned && t.groupId === group.id)
              const hex = CHROME_GROUP_COLOR_HEX[group.color]
              const isDropTarget = dragOverGroupId === group.id
              const isEditing = editingGroupId === group.id

              return (
                <div
                  key={group.id}
                  onDragOver={(e) => {
                    if (draggingTabId === null) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (dragOverGroupId !== group.id) {
                      setDragOverGroupId(group.id)
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverGroupId((prev) => (prev === group.id ? null : prev))
                    }
                  }}
                  onDrop={(e) => handleDropOnGroup(e, group.id)}
                  className={`rounded-xl border p-1.5 transition-all ${
                    isDropTarget
                      ? 'border-[#2563eb] bg-[#2563eb]/10 ring-2 ring-[#2563eb]/40 dark:border-[#60a5fa] dark:bg-[#3b82f6]/15'
                      : 'border-[#e2e5ec] bg-white/85 dark:border-[#242936] dark:bg-[#161a24]/90'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => void handleSaveEditGroup(e, group.id)}
                      className="space-y-2 p-1"
                    >
                      <input
                        type="text"
                        value={editGroupName}
                        onChange={(e) => setEditGroupName(e.target.value)}
                        maxLength={40}
                        autoFocus
                        className="w-full select-text rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2 py-1 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
                      />
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          {CHROME_GROUP_COLORS.map((colorKey) => (
                            <button
                              key={colorKey}
                              type="button"
                              onClick={() => setEditGroupColor(colorKey)}
                              className={`h-3.5 w-3.5 rounded-full ${
                                editGroupColor === colorKey
                                  ? 'scale-110 ring-2 ring-[#2563eb] ring-offset-1 dark:ring-offset-[#161a24]'
                                  : ''
                              }`}
                              style={{ backgroundColor: CHROME_GROUP_COLOR_HEX[colorKey] }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingGroupId(null)}
                            className="rounded px-1.5 py-0.5 text-[11px] text-[#64748b]"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-0.5 rounded bg-[#2563eb] px-2 py-0.5 text-[11px] font-medium text-white"
                          >
                            <Check className="h-3 w-3" />
                            <span>Guardar</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="group/hdr flex items-center gap-1 px-1 py-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          void renameOrRecolorCollection(group.id, { collapsed: !group.collapsed })
                        }
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold text-[#1e293b] dark:text-[#f1f5f9]"
                      >
                        {group.collapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                        )}
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: hex }}
                        />
                        <span className="truncate">{group.title || 'Colección'}</span>
                        <span className="rounded bg-black/5 px-1.5 text-[10px] font-normal text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                          {groupTabs.length}
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void newTabInCollection(group.id)}
                          title="Nueva pestaña dentro de esta colección"
                          className="rounded p-1 text-[#64748b] hover:bg-[#2563eb]/10 hover:text-[#2563eb] dark:text-[#94a3b8] dark:hover:text-[#60a5fa]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditGroup(group)}
                          title="Editar nombre y color de la colección"
                          className="rounded p-1 text-[#64748b] hover:bg-black/5 hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        {groups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void focusOnlyCollection(group.id)}
                            title="Mostrar solo esta colección (oculta las demás sin perderlas)"
                            className="rounded p-1 text-[#64748b] hover:bg-[#2563eb]/10 hover:text-[#2563eb] dark:text-[#94a3b8] dark:hover:text-[#60a5fa]"
                          >
                            <Focus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void hideCollection(group.id)}
                          title="Ocultar colección (guarda sus pestañas en Ocultas y libera RAM)"
                          className="rounded p-1 text-[#64748b] hover:bg-amber-500/15 hover:text-amber-700 dark:text-[#94a3b8] dark:hover:text-amber-300"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void ungroupCollection(group.id)}
                          title="Desagrupar pestañas"
                          className="rounded p-1 text-[#64748b] hover:bg-black/5 hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-white/10 dark:hover:text-white"
                        >
                          <Ungroup className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void closeCollectionTabs(group.id)}
                          title="Cerrar todas las pestañas de esta colección"
                          className="rounded p-1 text-[#64748b] hover:bg-rose-500/15 hover:text-rose-600 dark:text-[#94a3b8] dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {!group.collapsed && (
                    <div
                      className="mt-1 space-y-0.5 border-l-2 pl-1.5"
                      style={{ borderColor: `${hex}66` }}
                    >
                      {groupTabs.map((tab) => (
                        <TabRow
                          key={tab.id}
                          tab={tab}
                          groups={groups}
                          inGroup
                          isDraggingAny={draggingTabId !== null}
                          isBeingDragged={draggingTabId === tab.id}
                          onDragStartTab={setDraggingTabId}
                          onDragEndTab={clearDragState}
                          onDropOnTab={handleDropOnTab}
                          onOpenContextMenu={handleOpenContextMenu}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )}

        {/* Pestañas abiertas normales (también zona de drop para sacar pestañas de colecciones) */}
        {(ungroupedTabs.length > 0 || draggingTabId !== null || (pinnedTabs.length === 0 && groups.length === 0)) && (
          <section
            aria-label="Pestañas abiertas"
            onDragOver={(e) => {
              if (draggingTabId === null) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setIsUngroupedDropOver(true)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsUngroupedDropOver(false)
              }
            }}
            onDrop={handleDropOnUngroupedZone}
            className={`rounded-xl p-1 transition-colors ${
              isUngroupedDropOver
                ? 'bg-[#2563eb]/10 ring-2 ring-[#2563eb]/40 dark:bg-[#3b82f6]/15'
                : ''
            }`}
          >
            {ungroupedTabs.length > 0 && (
              <div className="mb-1 flex items-center justify-between px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                <span>Pestañas ({ungroupedTabs.length})</span>
                {draggingTabId !== null && (
                  <span className="font-normal normal-case text-[#2563eb] dark:text-[#60a5fa]">
                    Suelta para desagrupar
                  </span>
                )}
              </div>
            )}

            {ungroupedTabs.length === 0 ? (
              draggingTabId !== null ? (
                <div className="rounded-lg border border-dashed border-[#2563eb]/40 px-3 py-2.5 text-center text-[11px] text-[#2563eb] dark:text-[#93c5fd]">
                  Suelta aquí para sacar de la colección
                </div>
              ) : (
                <div className="px-3 py-6 text-center text-xs text-[#94a3b8] dark:text-[#64748b]">
                  Vista limpia.
                  {hiddenCollections.length > 0 && (
                    <>
                      <br />
                      Recupera una colección oculta abajo.
                    </>
                  )}
                </div>
              )
            ) : (
              <div className="space-y-0.5">
                {ungroupedTabs.map((tab) => (
                  <TabRow
                    key={tab.id}
                    tab={tab}
                    groups={groups}
                    inGroup={false}
                    isDraggingAny={draggingTabId !== null}
                    isBeingDragged={draggingTabId === tab.id}
                    onDragStartTab={setDraggingTabId}
                    onDragEndTab={clearDragState}
                    onDropOnTab={handleDropOnTab}
                    onOpenContextMenu={handleOpenContextMenu}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Bandeja compacta fija ABAJO para recuperar colecciones ocultas en 1 clic (estilo Nexo) */}
      {hiddenCollections.length > 0 && (
        <section
          aria-label="Colecciones ocultas"
          className="border-t border-[#e2e5ec]/80 bg-[#eef1f7]/75 px-2.5 py-2 dark:border-[#242936] dark:bg-[#11141d]/85"
        >
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setHiddenTrayOpen((prev) => !prev)}
              aria-expanded={hiddenTrayOpen}
              className="flex min-w-0 items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748b] transition-colors hover:text-[#1e293b] dark:text-[#94a3b8] dark:hover:text-[#e2e8f0]"
            >
              {hiddenTrayOpen ? (
                <ChevronDown className="h-3 w-3 shrink-0" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0" />
              )}
              <EyeOff className="h-3 w-3 shrink-0" />
              <span className="truncate">Ocultas ({hiddenCollections.length})</span>
            </button>

            <button
              type="button"
              onClick={() => void restoreAllHiddenCollections()}
              title="Restaurar todas las colecciones ocultas"
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#2563eb] transition-colors hover:bg-[#dce7ff]/70 dark:text-[#60a5fa] dark:hover:bg-[#2563eb]/20"
            >
              <Eye className="h-3 w-3" />
              <span>Mostrar todas</span>
            </button>
          </div>

          {hiddenTrayOpen && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {hiddenCollections.map((col) => (
                <div
                  key={col.id}
                  className="group/chip inline-flex max-w-full items-center rounded-full border border-[#dce2ee] bg-white text-[11.5px] font-medium text-[#334155] shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-all hover:border-[#2563eb]/50 hover:bg-[#f4f8ff] dark:border-[#2a3244] dark:bg-[#1a1f2c] dark:text-[#cbd5e1] dark:shadow-none dark:hover:border-[#3b82f6]/60 dark:hover:bg-[#1f2940]"
                >
                  <button
                    type="button"
                    onClick={() => void restoreHiddenCollection(col.id)}
                    title={`Abrir colección «${col.name}» (${col.tabs.length} pestañas)`}
                    className="inline-flex items-center gap-1.5 py-1 pr-2 pl-2.5 hover:text-[#1d4ed8] dark:hover:text-[#93c5fd]"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: CHROME_GROUP_COLOR_HEX[col.color] }}
                    />
                    <span className="max-w-[125px] truncate">{col.name}</span>
                    <span className="shrink-0 text-[10px] text-[#94a3b8] group-hover/chip:text-[#2563eb] dark:text-[#64748b] dark:group-hover/chip:text-[#93c5fd]">
                      {col.tabs.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteHiddenCollection(col.id)}
                    title={`Eliminar colección oculta «${col.name}»`}
                    className="mr-1 hidden rounded-full p-0.5 text-[#94a3b8] hover:bg-rose-500/15 hover:text-rose-600 group-hover/chip:inline-flex dark:hover:text-rose-400"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Menú contextual con clic derecho sobre cualquier pestaña */}
      {contextMenu && (
        <div
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 overflow-hidden rounded-xl border border-[#d6dbe5] bg-white py-1 text-xs shadow-xl dark:border-[#2e3545] dark:bg-[#191e29]"
        >
          <button
            type="button"
            onClick={() => {
              const t = contextMenu.tab
              setContextMenu(null)
              void togglePinTab(t.id, t.pinned)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            {contextMenu.tab.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
            <span>{contextMenu.tab.pinned ? 'Desfijar pestaña' : 'Fijar pestaña'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const t = contextMenu.tab
              setContextMenu(null)
              void duplicateTab(t.id)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Duplicar pestaña</span>
          </button>

          {isAllowedRemoteUrl(contextMenu.tab.url) && (
            <button
              type="button"
              onClick={() => {
                const t = contextMenu.tab
                setContextMenu(null)
                void addTool({
                  name: t.title || t.url,
                  url: t.url,
                  categoryId: toolCategories[0]?.id ?? 'cat-productividad',
                  favicon: t.favicon
                }).then((ok) => {
                  if (ok) setActiveSection('tools')
                })
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
              <span>Guardar en Herramientas</span>
            </button>
          )}

          {isTabEligibleForDiscard(contextMenu.tab) && (
            <button
              type="button"
              onClick={() => {
                const t = contextMenu.tab
                setContextMenu(null)
                void discardTab(t.id)
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <Moon className="h-3.5 w-3.5 text-emerald-600" />
              <span>Suspender (ahorrar RAM)</span>
            </button>
          )}

          <div className="my-1 border-t border-[#e2e5ec] dark:border-[#2a303d]" />

          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
            Mover a colección
          </div>

          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              disabled={contextMenu.tab.groupId === g.id}
              onClick={() => {
                const t = contextMenu.tab
                setContextMenu(null)
                void moveTabToGroup(t.id, g.id, false)
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] disabled:opacity-45 dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: CHROME_GROUP_COLOR_HEX[g.color] }}
              />
              <span className="truncate">{g.title || 'Colección'}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              const t = contextMenu.tab
              setContextMenu(null)
              void createCollectionFromTab(t.id, 'Nueva colección', 'blue')
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#2563eb] hover:bg-[#f1f5f9] dark:text-[#60a5fa] dark:hover:bg-[#242b3b]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Nueva colección con esta</span>
          </button>

          {contextMenu.tab.groupId >= 0 && (
            <button
              type="button"
              onClick={() => {
                const t = contextMenu.tab
                setContextMenu(null)
                void moveTabToGroup(t.id, null, false)
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <Ungroup className="h-3.5 w-3.5" />
              <span>Sacar de colección</span>
            </button>
          )}

          <div className="my-1 border-t border-[#e2e5ec] dark:border-[#2a303d]" />

          <button
            type="button"
            onClick={() => {
              const t = contextMenu.tab
              setContextMenu(null)
              void closeTab(t.id)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cerrar pestaña</span>
          </button>
        </div>
      )}
    </div>
  )
}
