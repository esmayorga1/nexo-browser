import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type JSX,
  type MouseEvent as ReactMouseEvent
} from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderPlus,
  Layers,
  Pin,
  Plus,
  Users
} from 'lucide-react'
import {
  GROUP_COLORS,
  MAX_GROUPS_PER_WORKSPACE,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH
} from '@shared/constants'
import type { TabState } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import { ProfileSwitcher } from '@renderer/components/ProfileSwitcher'
import { WorkspaceBar } from '@renderer/components/WorkspaceBar'
import {
  NEXO_TAB_DRAG_MIME,
  TabItem,
  type TabDropPosition
} from '@renderer/components/TabItem'
import { TabGroupSection } from '@renderer/components/TabGroupSection'

function clampWidth(width: number): number {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.round(width)))
}

export function Sidebar(): JSX.Element | null {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const groupActionError = useBrowserStore((state) => state.groupActionError)
  const createTab = useBrowserStore((state) => state.createTab)
  const closeTab = useBrowserStore((state) => state.closeTab)
  const activateTab = useBrowserStore((state) => state.activateTab)
  const togglePinTab = useBrowserStore((state) => state.togglePinTab)
  const moveTab = useBrowserStore((state) => state.moveTab)
  const createGroup = useBrowserStore((state) => state.createGroup)
  const updateGroup = useBrowserStore((state) => state.updateGroup)
  const toggleGroupCollapse = useBrowserStore((state) => state.toggleGroupCollapse)
  const deleteGroup = useBrowserStore((state) => state.deleteGroup)
  const clearGroupActionError = useBrowserStore((state) => state.clearGroupActionError)
  const setSidebarWidth = useBrowserStore((state) => state.setSidebarWidth)
  const openProfileModal = useBrowserStore((state) => state.openProfileModal)
  const openWorkspaceModal = useBrowserStore((state) => state.openWorkspaceModal)

  const isSidebarOpen = snapshot?.isSidebarOpen ?? true
  const storeWidth = snapshot?.sidebarWidth ?? SIDEBAR_DEFAULT_WIDTH
  const tabs = snapshot?.tabs ?? []
  const groups = [...(snapshot?.groups ?? [])].sort((a, b) => a.order - b.order)
  const activeTabId = snapshot?.activeTabId ?? null

  const [localWidth, setLocalWidth] = useState<number>(storeWidth)
  const [isResizing, setIsResizing] = useState<boolean>(false)
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null)
  const [isPinnedDropOver, setIsPinnedDropOver] = useState<boolean>(false)
  const [isNormalDropOver, setIsNormalDropOver] = useState<boolean>(false)

  // Micro-formulario inline para crear una colección rápidamente
  const [isCreatingGroup, setIsCreatingGroup] = useState<boolean>(false)
  const [newGroupName, setNewGroupName] = useState<string>('')
  const [newGroupColor, setNewGroupColor] = useState<string>(GROUP_COLORS[0])
  const [localGroupError, setLocalGroupError] = useState<string | null>(null)
  const [isHiddenTrayCollapsed, setIsHiddenTrayCollapsed] = useState<boolean>(false)

  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (!isResizing) {
      setLocalWidth(storeWidth)
    }
  }, [storeWidth, isResizing])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  if (!isSidebarOpen) {
    return null
  }

  const visibleGroups = groups.filter((group) => !group.isHidden)
  const hiddenGroups = groups.filter((group) => group.isHidden)
  const hiddenGroupIds = new Set(hiddenGroups.map((group) => group.id))

  const pinnedTabs = tabs
    .filter((tab) => tab.isPinned)
    .sort((a, b) => a.order - b.order)

  const ungroupedTabs = tabs
    .filter((tab) => !tab.isPinned && tab.groupId === null)
    .sort((a, b) => a.order - b.order)

  const visibleTabsCount = tabs.filter(
    (tab) => tab.isPinned || tab.groupId === null || !hiddenGroupIds.has(tab.groupId)
  ).length

  const getGroupTabs = (groupId: string): TabState[] =>
    tabs
      .filter((tab) => !tab.isPinned && tab.groupId === groupId)
      .sort((a, b) => a.order - b.order)

  const handleHideGroup = (groupId: string): void => {
    setIsHiddenTrayCollapsed(false)
    void updateGroup({ groupId, isHidden: true })
  }

  const handleRestoreGroup = (groupId: string): void => {
    void updateGroup({ groupId, isHidden: false, isCollapsed: false })
  }

  const handleFocusOnlyGroup = (targetGroupId: string): void => {
    setIsHiddenTrayCollapsed(false)
    for (const group of groups) {
      if (group.id === targetGroupId) {
        if (group.isHidden || group.isCollapsed) {
          void updateGroup({ groupId: group.id, isHidden: false, isCollapsed: false })
        }
      } else if (!group.isHidden) {
        void updateGroup({ groupId: group.id, isHidden: true })
      }
    }
  }

  const handleShowAllGroups = (): void => {
    for (const group of hiddenGroups) {
      void updateGroup({ groupId: group.id, isHidden: false })
    }
  }

  const canCreateGroup = groups.length < MAX_GROUPS_PER_WORKSPACE
  const draggedTab = draggingTabId
    ? tabs.find((tab) => tab.id === draggingTabId) ?? null
    : null

  const handleResizeStart = (event: ReactMouseEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = localWidth
    let latestWidth = startWidth

    setIsResizing(true)
    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const handleMouseMove = (moveEvent: MouseEvent): void => {
      const nextWidth = clampWidth(startWidth + (moveEvent.clientX - startX))
      latestWidth = nextWidth
      setLocalWidth(nextWidth)

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null
          void setSidebarWidth(latestWidth, true)
        })
      }
    }

    const handleMouseUp = (): void => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
      setIsResizing(false)

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      void setSidebarWidth(latestWidth, true)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
  }

  const handleDragStartTab = (tabId: string): void => {
    setDraggingTabId(tabId)
  }

  const handleDragEndTab = (): void => {
    setDraggingTabId(null)
    setIsPinnedDropOver(false)
    setIsNormalDropOver(false)
  }

  const handleDropOnTab = (
    draggedId: string,
    targetTab: TabState,
    position: TabDropPosition
  ): void => {
    if (draggedId === targetTab.id) return

    const destinationList = targetTab.isPinned
      ? pinnedTabs
      : targetTab.groupId !== null
        ? getGroupTabs(targetTab.groupId)
        : ungroupedTabs

    const withoutDragged = destinationList.filter((item) => item.id !== draggedId)
    const targetIdx = withoutDragged.findIndex((item) => item.id === targetTab.id)
    if (targetIdx === -1) return

    const targetIndex = position === 'before' ? targetIdx : targetIdx + 1

    void moveTab({
      tabId: draggedId,
      targetPinned: targetTab.isPinned,
      targetGroupId: targetTab.isPinned ? null : targetTab.groupId,
      targetIndex
    })
  }

  const handleDropIntoGroup = (draggedId: string, groupId: string): void => {
    const currentGroupTabs = getGroupTabs(groupId).filter((t) => t.id !== draggedId)
    void moveTab({
      tabId: draggedId,
      targetPinned: false,
      targetGroupId: groupId,
      targetIndex: currentGroupTabs.length
    })
  }

  const extractDraggedTabId = (event: DragEvent<HTMLElement>): string | null => {
    return (
      event.dataTransfer.getData(NEXO_TAB_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain') ||
      draggingTabId
    )
  }

  const handlePinnedZoneDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!draggingTabId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (!isPinnedDropOver) setIsPinnedDropOver(true)
  }

  const handlePinnedZoneDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    const related = event.relatedTarget as Node | null
    if (!related || !event.currentTarget.contains(related)) {
      setIsPinnedDropOver(false)
    }
  }

  const handlePinnedZoneDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setIsPinnedDropOver(false)
    const draggedId = extractDraggedTabId(event)
    if (draggedId) {
      const remaining = pinnedTabs.filter((t) => t.id !== draggedId)
      void moveTab({
        tabId: draggedId,
        targetPinned: true,
        targetGroupId: null,
        targetIndex: remaining.length
      })
    }
    handleDragEndTab()
  }

  const handleNormalZoneDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!draggingTabId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (!isNormalDropOver) setIsNormalDropOver(true)
  }

  const handleNormalZoneDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    const related = event.relatedTarget as Node | null
    if (!related || !event.currentTarget.contains(related)) {
      setIsNormalDropOver(false)
    }
  }

  const handleNormalZoneDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setIsNormalDropOver(false)
    const draggedId = extractDraggedTabId(event)
    if (draggedId) {
      const remaining = ungroupedTabs.filter((t) => t.id !== draggedId)
      void moveTab({
        tabId: draggedId,
        targetPinned: false,
        targetGroupId: null,
        targetIndex: remaining.length
      })
    }
    handleDragEndTab()
  }

  const handleCreateGroupSubmit = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    const trimmed = newGroupName.trim()
    if (!trimmed) {
      setLocalGroupError('Escribe un nombre para el grupo.')
      return
    }

    setLocalGroupError(null)
    clearGroupActionError()
    const result = await createGroup({
      name: trimmed,
      color: newGroupColor
    })
    if (result.ok) {
      setNewGroupName('')
      setNewGroupColor(GROUP_COLORS[(groups.length + 1) % GROUP_COLORS.length])
      setIsCreatingGroup(false)
    }
  }

  const tabCountLabel =
    visibleTabsCount === 0
      ? 'Sin pestañas'
      : visibleTabsCount === 1
        ? '1 pestaña'
        : `${visibleTabsCount} pestañas`
  const displayedGroupError = localGroupError ?? groupActionError

  return (
    <aside
      style={{ width: `${localWidth}px` }}
      aria-label="Barra lateral de pestañas"
      className="nexo-chrome relative flex h-full shrink-0 flex-col border-r border-[#e2e5ec] bg-[#f6f8fc] dark:border-[#2a303d] dark:bg-[#141720]"
    >
      {/* Cabecera compacta: barra de espacios de trabajo */}
      <div className="border-b border-[#e2e5ec]/80 px-2.5 py-2 dark:border-[#2a303d]/80">
        <WorkspaceBar />
      </div>

      {/* Acciones rápidas: Nueva pestaña + Nueva colección */}
      <div className="space-y-2 px-2.5 pt-2.5 pb-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void createTab()}
            aria-label="Abrir nueva pestaña"
            title="Nueva pestaña (Ctrl+T)"
            className="flex h-8.5 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#dfe4ee] bg-[#ffffff] px-2.5 text-[12.5px] font-medium text-[#0f172a] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-150 hover:border-[#c8d2e5] hover:bg-[#fcfdff] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:border-[#282f3f] dark:bg-[#1c2130] dark:text-[#f3f4f6] dark:shadow-none dark:hover:border-[#374158] dark:hover:bg-[#23293b] dark:focus-visible:ring-[#3b82f6]"
          >
            <Plus
              className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]"
              aria-hidden="true"
            />
            <span className="truncate">Nueva pestaña</span>
          </button>

          <button
            type="button"
            disabled={!canCreateGroup && !isCreatingGroup}
            onClick={() => {
              setLocalGroupError(null)
              clearGroupActionError()
              setIsCreatingGroup((prev) => !prev)
            }}
            aria-label="Crear colección de pestañas"
            aria-expanded={isCreatingGroup}
            title={
              canCreateGroup
                ? 'Crear nueva colección'
                : `Límite máximo (${MAX_GROUPS_PER_WORKSPACE}) de colecciones alcanzado`
            }
            className={[
              'flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:focus-visible:ring-[#3b82f6]',
              isCreatingGroup
                ? 'border-[#2563eb]/50 bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6]/60 dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                : 'border-[#dfe4ee] bg-[#ffffff] text-[#475569] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#c8d2e5] hover:text-[#0f172a] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#282f3f] dark:bg-[#1c2130] dark:text-[#cbd5e1] dark:shadow-none dark:hover:border-[#374158] dark:hover:text-[#f8fafc]'
            ].join(' ')}
          >
            <FolderPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {localWidth >= 250 && <span>Colección</span>}
          </button>
        </div>

        {/* Micro-formulario inline para crear una colección */}
        {isCreatingGroup && (
          <form
            onSubmit={(event) => void handleCreateGroupSubmit(event)}
            className="space-y-2 rounded-xl border border-[#dfe4ee] bg-[#ffffff] p-2.5 shadow-xs dark:border-[#2a303d] dark:bg-[#1c212c] dark:shadow-none"
          >
            <input
              type="text"
              maxLength={32}
              value={newGroupName}
              onChange={(event) => {
                setNewGroupName(event.target.value)
                if (localGroupError) setLocalGroupError(null)
                if (groupActionError) clearGroupActionError()
              }}
              placeholder="Nombre de la colección..."
              aria-label="Nombre de la nueva colección"
              autoFocus
              className="h-7 w-full rounded-md border border-[#e2e5ec] bg-[#f8f9fb] px-2 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] dark:border-[#2a303d] dark:bg-[#141720] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6]"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {GROUP_COLORS.map((swatch) => {
                const selected = newGroupColor.toLowerCase() === swatch.toLowerCase()
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setNewGroupColor(swatch)}
                    aria-label={`Color ${swatch}`}
                    aria-pressed={selected}
                    style={{ backgroundColor: swatch }}
                    className={[
                      'flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110',
                      selected
                        ? 'ring-2 ring-[#111827] ring-offset-1 dark:ring-[#f3f4f6] dark:ring-offset-[#1c212c]'
                        : ''
                    ].join(' ')}
                  >
                    {selected && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                  </button>
                )
              })}
            </div>

            {displayedGroupError && (
              <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                {displayedGroupError}
              </p>
            )}

            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => {
                  setIsCreatingGroup(false)
                  setLocalGroupError(null)
                  clearGroupActionError()
                }}
                className="rounded-md px-2 py-1 text-[11px] font-medium text-[#64748b] hover:bg-[#edf0f5] dark:text-[#94a3b8] dark:hover:bg-[#272e3e]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
              >
                Crear
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Área desplazable con Fijadas, Colecciones visibles y Pestañas normales */}
      <div
        role="tablist"
        aria-label="Pestañas abiertas"
        aria-orientation="vertical"
        className="nexo-scrollbar flex flex-1 flex-col gap-2 overflow-y-auto px-2.5 py-1.5"
      >
        {/* 1. Sección Fijadas */}
        {(pinnedTabs.length > 0 || draggingTabId !== null) && (
          <section
            aria-label="Pestañas fijadas"
            onDragOver={handlePinnedZoneDragOver}
            onDragLeave={handlePinnedZoneDragLeave}
            onDrop={handlePinnedZoneDrop}
            className={[
              'rounded-xl border p-1 transition-colors duration-150',
              isPinnedDropOver
                ? 'border-[#2563eb] bg-[#2563eb]/[0.07] dark:border-[#3b82f6] dark:bg-[#3b82f6]/[0.12]'
                : pinnedTabs.length > 0
                  ? 'border-[#e2e6f0] bg-[#eef1f8]/70 dark:border-[#242b3a] dark:bg-[#181c28]/70'
                  : 'border-dashed border-[#cbd5e1] bg-transparent dark:border-[#323a4b]'
            ].join(' ')}
          >
            <div className="mb-1 flex items-center justify-between px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
              <span className="flex items-center gap-1">
                <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Fijadas</span>
              </span>
              {pinnedTabs.length > 0 && <span>{pinnedTabs.length}</span>}
            </div>

            {pinnedTabs.length > 0 ? (
              <div className="space-y-0.5">
                {pinnedTabs.map((tab) => (
                  <TabItem
                    key={tab.id}
                    tab={tab}
                    variant="pinned"
                    isActive={tab.id === activeTabId}
                    draggingTabId={draggingTabId}
                    onActivate={(id) => void activateTab(id)}
                    onClose={(id) => void closeTab(id)}
                    onTogglePin={(id) => void togglePinTab(id)}
                    onDragStartTab={handleDragStartTab}
                    onDragEndTab={handleDragEndTab}
                    onDropOnTab={handleDropOnTab}
                  />
                ))}
              </div>
            ) : (
              <div className="py-2 text-center text-[11px] font-medium text-[#64748b] dark:text-[#94a3b8]">
                Soltar aquí para fijar
              </div>
            )}
          </section>
        )}

        {/* 2. Sección Colecciones visibles */}
        {visibleGroups.length > 0 && (
          <section aria-label="Colecciones de pestañas" className="space-y-1.5">
            {visibleGroups.map((group) => (
              <TabGroupSection
                key={group.id}
                group={group}
                tabs={getGroupTabs(group.id)}
                activeTabId={activeTabId}
                draggingTabId={draggingTabId}
                canFocusOnly={visibleGroups.length > 1}
                onActivateTab={(id) => void activateTab(id)}
                onCloseTab={(id) => void closeTab(id)}
                onTogglePinTab={(id) => void togglePinTab(id)}
                onCreateTabInGroup={(groupId) => void createTab(undefined, { groupId })}
                onToggleCollapse={(groupId) => void toggleGroupCollapse(groupId)}
                onHideGroup={handleHideGroup}
                onFocusOnlyGroup={handleFocusOnlyGroup}
                onUpdateGroup={updateGroup}
                onDeleteGroup={deleteGroup}
                onDragStartTab={handleDragStartTab}
                onDragEndTab={handleDragEndTab}
                onDropOnTab={handleDropOnTab}
                onDropIntoGroup={handleDropIntoGroup}
              />
            ))}
          </section>
        )}

        {/* 3. Sección Pestañas normales (sin encabezado "PESTAÑAS 0" cuando está vacía) */}
        <section
          aria-label="Pestañas sin agrupar"
          onDragOver={handleNormalZoneDragOver}
          onDragLeave={handleNormalZoneDragLeave}
          onDrop={handleNormalZoneDrop}
          className={[
            'flex flex-1 flex-col rounded-xl border p-0.5 transition-colors duration-150',
            isNormalDropOver
              ? 'border-[#2563eb] bg-[#2563eb]/[0.06] dark:border-[#3b82f6] dark:bg-[#3b82f6]/[0.10]'
              : 'border-transparent'
          ].join(' ')}
        >
          {ungroupedTabs.length > 0 && (pinnedTabs.length > 0 || visibleGroups.length > 0) && (
            <div className="mb-1 flex items-center justify-between px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
              <span>Pestañas</span>
              <span>{ungroupedTabs.length}</span>
            </div>
          )}

          {ungroupedTabs.length > 0 && (
            <div className="space-y-0.5">
              {ungroupedTabs.map((tab) => (
                <TabItem
                  key={tab.id}
                  tab={tab}
                  isActive={tab.id === activeTabId}
                  draggingTabId={draggingTabId}
                  onActivate={(id) => void activateTab(id)}
                  onClose={(id) => void closeTab(id)}
                  onTogglePin={(id) => void togglePinTab(id)}
                  onDragStartTab={handleDragStartTab}
                  onDragEndTab={handleDragEndTab}
                  onDropOnTab={handleDropOnTab}
                />
              ))}
            </div>
          )}

          {visibleTabsCount === 0 && visibleGroups.length === 0 && !draggedTab && (
            <div className="mt-4 px-3 py-4 text-center text-[11px] leading-relaxed text-[#94a3b8] dark:text-[#64748b]">
              {hiddenGroups.length > 0 ? (
                <>
                  Vista limpia.
                  <br />
                  Recupera una colección oculta abajo o pulsa{' '}
                  <span className="font-medium text-[#64748b] dark:text-[#94a3b8]">Ctrl+T</span>.
                </>
              ) : (
                <>
                  Sin pestañas abiertas.
                  <br />
                  Pulsa <span className="font-medium text-[#64748b] dark:text-[#94a3b8]">Ctrl+T</span>{' '}
                  o escribe una dirección arriba.
                </>
              )}
            </div>
          )}

          {ungroupedTabs.length === 0 &&
            draggedTab &&
            (draggedTab.isPinned || draggedTab.groupId !== null) && (
              <div className="mt-1 rounded-lg border border-dashed border-[#cbd5e1] py-3 text-center text-[11px] font-medium text-[#64748b] dark:border-[#323a4b] dark:text-[#94a3b8]">
                Soltar aquí para mover a pestañas normales
              </div>
            )}
        </section>
      </div>

      {/* Bandeja rápida para recuperar colecciones ocultas en 1 clic */}
      {hiddenGroups.length > 0 && (
        <section
          aria-label="Colecciones ocultas"
          className="border-t border-[#e2e5ec]/80 bg-[#eef1f7]/70 px-2.5 py-2 dark:border-[#262c3a] dark:bg-[#11141d]/80"
        >
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setIsHiddenTrayCollapsed((prev) => !prev)}
              aria-expanded={!isHiddenTrayCollapsed}
              className="flex min-w-0 items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#64748b] transition-colors hover:text-[#1e293b] dark:text-[#94a3b8] dark:hover:text-[#e2e8f0]"
            >
              {isHiddenTrayCollapsed ? (
                <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <EyeOff className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">Ocultas ({hiddenGroups.length})</span>
            </button>

            <button
              type="button"
              onClick={handleShowAllGroups}
              title="Mostrar todas las colecciones ocultas a la vez"
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#2563eb] transition-colors hover:bg-[#dce7ff]/70 dark:text-[#60a5fa] dark:hover:bg-[#2563eb]/20"
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              <span>Mostrar todas</span>
            </button>
          </div>

          {!isHiddenTrayCollapsed && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {hiddenGroups.map((group) => {
                const count = getGroupTabs(group.id).length
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => handleRestoreGroup(group.id)}
                    title={`Mostrar colección "${group.name}" (${count} ${count === 1 ? 'pestaña' : 'pestañas'})`}
                    className="group/chip inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#dce2ee] bg-[#ffffff] px-2.5 py-1 text-[11.5px] font-medium text-[#334155] shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition-all duration-150 hover:border-[#2563eb]/50 hover:bg-[#f4f8ff] hover:text-[#1d4ed8] dark:border-[#2a3244] dark:bg-[#1a1f2c] dark:text-[#cbd5e1] dark:shadow-none dark:hover:border-[#3b82f6]/60 dark:hover:bg-[#1f2940] dark:hover:text-[#93c5fd]"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: group.color }}
                      className="h-2 w-2 shrink-0 rounded-full"
                    />
                    <span className="truncate max-w-[130px]">{group.name}</span>
                    <span className="shrink-0 text-[10px] text-[#94a3b8] group-hover/chip:text-[#2563eb] dark:text-[#64748b] dark:group-hover/chip:text-[#93c5fd]">
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Pie: selector de perfil + contador y accesos rápidos */}
      <div className="flex flex-col gap-2 border-t border-[#e2e5ec]/80 px-2.5 pt-2 pb-2 dark:border-[#2a303d]/80">
        <ProfileSwitcher direction="up" />

        <div className="flex items-center justify-between gap-1 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
          <span className="truncate pl-0.5">{tabCountLabel}</span>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => void openWorkspaceModal()}
              aria-label="Abrir gestor de espacios"
              title="Gestionar espacios de trabajo"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Espacios</span>
            </button>

            <button
              type="button"
              onClick={() => void openProfileModal()}
              aria-label="Abrir gestor de perfiles"
              title="Gestionar perfiles"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
            >
              <Users className="h-3 w-3" aria-hidden="true" />
              <span>Perfiles</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tirador vertical para redimensionar */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar barra lateral"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={localWidth}
        onMouseDown={handleResizeStart}
        title="Arrastrar para cambiar el ancho de la barra lateral"
        className={[
          'absolute top-0 -right-1 bottom-0 z-20 w-2 cursor-col-resize transition-colors',
          isResizing
            ? 'bg-[#2563eb]/40 dark:bg-[#3b82f6]/40'
            : 'hover:bg-[#2563eb]/25 dark:hover:bg-[#3b82f6]/25'
        ].join(' ')}
      />
    </aside>
  )
}
