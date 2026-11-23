import {
  useEffect,
  useState,
  type DragEvent,
  type JSX,
  type KeyboardEvent,
  type MouseEvent
} from 'react'
import { AlertCircle, Compass, Globe, Loader2, Moon, Pin, PinOff, X } from 'lucide-react'
import type { TabState } from '@shared/types'

export const NEXO_TAB_DRAG_MIME = 'application/x-nexo-tab-id'

export type TabDropPosition = 'before' | 'after'

interface TabItemProps {
  tab: TabState
  isActive: boolean
  variant?: 'default' | 'pinned'
  draggingTabId: string | null
  onActivate: (tabId: string) => void
  onClose: (tabId: string) => void
  onTogglePin: (tabId: string) => void
  onDragStartTab: (tabId: string) => void
  onDragEndTab: () => void
  onDropOnTab: (
    draggedTabId: string,
    targetTab: TabState,
    position: TabDropPosition
  ) => void
}

export function TabItem({
  tab,
  isActive,
  variant = 'default',
  draggingTabId,
  onActivate,
  onClose,
  onTogglePin,
  onDragStartTab,
  onDragEndTab,
  onDropOnTab
}: TabItemProps): JSX.Element {
  const [faviconError, setFaviconError] = useState<boolean>(false)
  const [dropPosition, setDropPosition] = useState<TabDropPosition | null>(null)

  useEffect(() => {
    setFaviconError(false)
  }, [tab.favicon])

  useEffect(() => {
    if (!draggingTabId) {
      setDropPosition(null)
    }
  }, [draggingTabId])

  const displayTitle = tab.title.trim() || 'Nueva pestaña'
  const isPinnedVariant = variant === 'pinned'
  const isBeingDragged = draggingTabId === tab.id

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.button === 1) {
      event.preventDefault()
    }
  }

  const handleAuxClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.button === 1) {
      event.preventDefault()
      onClose(tab.id)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onActivate(tab.id)
    }
  }

  const handleDragStart = (event: DragEvent<HTMLDivElement>): void => {
    event.dataTransfer.setData(NEXO_TAB_DRAG_MIME, tab.id)
    event.dataTransfer.setData('text/plain', tab.id)
    event.dataTransfer.effectAllowed = 'move'
    onDragStartTab(tab.id)
  }

  const handleDragEnd = (): void => {
    setDropPosition(null)
    onDragEndTab()
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (draggingTabId === tab.id) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const nextPosition: TabDropPosition =
      event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    if (dropPosition !== nextPosition) {
      setDropPosition(nextPosition)
    }
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    const related = event.relatedTarget as Node | null
    if (!related || !event.currentTarget.contains(related)) {
      setDropPosition(null)
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    const draggedId =
      event.dataTransfer.getData(NEXO_TAB_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain') ||
      draggingTabId

    const rect = event.currentTarget.getBoundingClientRect()
    const position: TabDropPosition =
      event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'

    setDropPosition(null)
    if (draggedId && draggedId !== tab.id) {
      onDropOnTab(draggedId, tab, position)
    }
    onDragEndTab()
  }

  const renderIcon = (): JSX.Element => {
    if (tab.isLoading) {
      return (
        <Loader2
          className="h-3.5 w-3.5 shrink-0 animate-spin text-[#2563eb] dark:text-[#3b82f6]"
          aria-hidden="true"
        />
      )
    }

    if (tab.loadError) {
      return (
        <AlertCircle
          className="h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400"
          aria-hidden="true"
        />
      )
    }

    if (tab.isInternal) {
      return (
        <Compass
          className={[
            'h-3.5 w-3.5 shrink-0',
            isActive
              ? 'text-[#2563eb] dark:text-[#3b82f6]'
              : 'text-[#64748b] dark:text-[#94a3b8]'
          ].join(' ')}
          aria-hidden="true"
        />
      )
    }

    if (tab.favicon && !faviconError) {
      return (
        <img
          src={tab.favicon}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFaviconError(true)}
          className="h-3.5 w-3.5 shrink-0 rounded-sm object-contain"
        />
      )
    }

    return (
      <Globe
        className="h-3.5 w-3.5 shrink-0 text-[#64748b] dark:text-[#94a3b8]"
        aria-hidden="true"
      />
    )
  }

  return (
    <div
      role="tab"
      tabIndex={0}
      draggable
      aria-selected={isActive}
      title={
        tab.isSuspended
          ? `${displayTitle} (suspendida para ahorrar memoria — haz clic para reactivar)`
          : isPinnedVariant
            ? `${displayTitle} (fijada · clic central para cerrar)`
            : displayTitle
      }
      onClick={() => onActivate(tab.id)}
      onMouseDown={handleMouseDown}
      onAuxClick={handleAuxClick}
      onKeyDown={handleKeyDown}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={[
        'group relative flex cursor-pointer items-center gap-2 rounded-lg transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:focus-visible:ring-[#3b82f6]',
        isPinnedVariant ? 'h-8 px-2' : 'h-9 px-2.5',
        isBeingDragged ? 'opacity-45' : tab.isSuspended && !isActive ? 'opacity-65 hover:opacity-100' : 'opacity-100',
        isActive
          ? 'bg-[#ffffff] text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-[#e2e5ec] dark:bg-[#222733] dark:text-[#f3f4f6] dark:shadow-none dark:ring-[#2a303d]'
          : isPinnedVariant
            ? 'bg-[#f1f3f8]/70 text-[#334155] hover:bg-[#e9edf5] hover:text-[#111827] dark:bg-[#1b202b]/80 dark:text-[#cbd5e1] dark:hover:bg-[#222836] dark:hover:text-[#f3f4f6]'
            : 'text-[#475569] hover:bg-[#edf0f5] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#1e2330] dark:hover:text-[#f3f4f6]'
      ].join(' ')}
    >
      {/* Indicador de soltado superior */}
      {dropPosition === 'before' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-0.5 right-1.5 left-1.5 z-20 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6]"
        />
      )}

      {/* Indicador de soltado inferior */}
      {dropPosition === 'after' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-1.5 -bottom-0.5 left-1.5 z-20 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6]"
        />
      )}

      {isActive && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 left-0.5 w-[3px] rounded-full bg-[#2563eb] dark:bg-[#3b82f6]"
        />
      )}

      <div className="flex h-4 w-4 shrink-0 items-center justify-center">
        {renderIcon()}
      </div>

      <span
        className={[
          'min-w-0 flex-1 truncate font-medium',
          isPinnedVariant ? 'text-[12px] leading-4' : 'text-[13px] leading-5'
        ].join(' ')}
      >
        {displayTitle}
      </span>

      {tab.isSuspended && !isActive && (
        <Moon
          className="h-3 w-3 shrink-0 text-[#94a3b8] group-hover:hidden dark:text-[#64748b]"
          aria-label="Pestaña suspendida"
        />
      )}

      {isPinnedVariant ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onTogglePin(tab.id)
          }}
          aria-label={`Desfijar pestaña ${displayTitle}`}
          title="Desfijar pestaña"
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#64748b] opacity-0 transition-all duration-150 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[#e2e5ec] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#313849] dark:hover:text-[#f3f4f6]"
        >
          <PinOff className="h-3 w-3" />
        </button>
      ) : (
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onTogglePin(tab.id)
            }}
            aria-label={`Fijar pestaña ${displayTitle}`}
            title="Fijar pestaña"
            className="flex h-5 w-5 items-center justify-center rounded-md text-[#64748b] opacity-0 transition-all duration-150 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[#e2e5ec] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#313849] dark:hover:text-[#f3f4f6]"
          >
            <Pin className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onClose(tab.id)
            }}
            aria-label={`Cerrar pestaña ${displayTitle}`}
            title="Cerrar pestaña"
            className={[
              'flex h-5 w-5 items-center justify-center rounded-md text-[#64748b] transition-all duration-150 hover:bg-[#e2e5ec] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#313849] dark:hover:text-[#f3f4f6]',
              isActive
                ? 'opacity-75 hover:opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
            ].join(' ')}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
