import {
  useEffect,
  useState,
  type DragEvent,
  type FormEvent,
  type JSX,
  type MouseEvent as ReactMouseEvent
} from 'react'
import {
  Check,
  ExternalLink,
  Globe,
  Pencil,
  Plus,
  Power,
  Star,
  Trash2,
  X
} from 'lucide-react'
import { DEFAULT_WORKSPACE_ID } from '@shared/constants'
import {
  doesTabUrlMatchFavorite,
  extractFavoriteDisplayHost,
  filterFavoritesForWorkspace,
  MAX_FAVORITE_SHORTCUTS,
  resolveFavoriteTabMatches,
  type FavoriteShortcut
} from '@shared/favorites'
import { isAllowedRemoteUrl } from '@shared/url'
import { NEXO_TAB_DRAG_MIME } from '@renderer/components/TabItem'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

const DESKTOP_FAVORITE_DRAG_MIME = 'application/x-nexo-desktop-favorite-id'

type DropPosition = 'before' | 'after'

interface FavoriteContextMenu {
  favorite: FavoriteShortcut
  x: number
  y: number
}

function FavoriteIcon({
  favicon,
  title
}: {
  favicon: string | null
  title: string
}): JSX.Element {
  const [failed, setFailed] = useState(false)

  if (favicon && !failed) {
    return (
      <img
        src={favicon}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-5 w-5 rounded-xs object-contain"
      />
    )
  }

  const initial = title.trim().charAt(0).toUpperCase()
  return (
    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#2563eb]/12 text-[11px] font-bold text-[#2563eb] dark:bg-[#3b82f6]/20 dark:text-[#93c5fd]">
      {initial || <Globe className="h-3.5 w-3.5" />}
    </span>
  )
}

export function FavoritesGrid({
  draggingExternalTabId = null,
  onExternalTabDropped
}: {
  draggingExternalTabId?: string | null
  onExternalTabDropped?: () => void
}): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const addFavorite = useBrowserStore((state) => state.addFavorite)
  const updateFavorite = useBrowserStore((state) => state.updateFavorite)
  const removeFavorite = useBrowserStore((state) => state.removeFavorite)
  const reorderFavorite = useBrowserStore((state) => state.reorderFavorite)
  const openFavorite = useBrowserStore((state) => state.openFavorite)
  const moveTab = useBrowserStore((state) => state.moveTab)
  const closeTab = useBrowserStore((state) => state.closeTab)

  const allFavorites = snapshot?.favorites ?? []
  const activeWorkspace = snapshot?.activeWorkspace ?? null
  const activeWorkspaceId = activeWorkspace?.id ?? DEFAULT_WORKSPACE_ID
  const workspacesCount = snapshot?.workspaces.length ?? 1
  const favorites = filterFavoritesForWorkspace(allFavorites, activeWorkspaceId)
  const tabs = snapshot?.tabs ?? []
  const activeTabId = snapshot?.activeTabId ?? null
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null

  const { tabByFavoriteId } = resolveFavoriteTabMatches(
    favorites,
    tabs
      .filter((tab) => !tab.isInternal)
      .map((tab) => ({
        id: tab.id,
        url: tab.url,
        pinned: tab.isPinned,
        active: tab.id === activeTabId,
        favoriteId: tab.favoriteId ?? null
      }))
  )

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [favicon, setFavicon] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [isTabDragOver, setIsTabDragOver] = useState(false)
  const [dropTarget, setDropTarget] = useState<{ id: string; position: DropPosition } | null>(null)
  const [contextMenu, setContextMenu] = useState<FavoriteContextMenu | null>(null)

  useEffect(() => {
    if (!contextMenu) return
    const close = (): void => setContextMenu(null)
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setContextMenu(null)
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [contextMenu])

  const canPinActiveTab = Boolean(
    activeTab &&
      !activeTab.isInternal &&
      isAllowedRemoteUrl(activeTab.url) &&
      favorites.length < MAX_FAVORITE_SHORTCUTS &&
      !favorites.some((fav) => doesTabUrlMatchFavorite(activeTab.url, fav.url))
  )

  const openAddManualForm = (): void => {
    setEditingId(null)
    setTitle('')
    setUrl('')
    setFavicon(null)
    setFormError(null)
    setIsFormOpen((prev) => !prev)
  }

  const openEditForm = (favorite: FavoriteShortcut): void => {
    setEditingId(favorite.id)
    setTitle(favorite.title)
    setUrl(favorite.url)
    setFavicon(favorite.favicon)
    setFormError(null)
    setIsFormOpen(true)
  }

  const handleQuickAddActiveTab = async (): Promise<void> => {
    if (!activeTab || activeTab.isInternal || !isAllowedRemoteUrl(activeTab.url)) return
    setFormError(null)
    const res = await addFavorite({
      title: (activeTab.title || extractFavoriteDisplayHost(activeTab.url)).slice(0, 60),
      url: activeTab.url,
      favicon: activeTab.favicon
    })
    if (!res.ok) {
      setFormError(res.error ?? 'No se pudo añadir a Favoritos.')
      return
    }
    // Fijar la pestaña, sacarla de colecciones y vincularla explícitamente a esta ficha 3×3
    await moveTab({
      tabId: activeTab.id,
      targetPinned: true,
      targetGroupId: null,
      targetIndex: 0,
      favoriteId: res.favorite?.id ?? null
    })
  }

  const isExternalTabDrag = (event: DragEvent<HTMLElement>): boolean => {
    if (draggingId !== null) return false
    if (draggingExternalTabId !== null) return true
    const types = Array.from(event.dataTransfer.types)
    return types.includes(NEXO_TAB_DRAG_MIME) || types.includes('text/plain')
  }

  const handleDropDraggedTab = async (
    event: DragEvent<HTMLElement>,
    insertRelativeTo?: { targetFavId: string; position: DropPosition }
  ): Promise<void> => {
    event.preventDefault()
    event.stopPropagation()
    setIsTabDragOver(false)
    setDropTarget(null)

    const tabId =
      event.dataTransfer.getData(NEXO_TAB_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain') ||
      draggingExternalTabId
    onExternalTabDropped?.()
    if (!tabId) return

    const draggedTab = tabs.find((t) => t.id === tabId)
    if (!draggedTab) return

    if (draggedTab.isInternal || !isAllowedRemoteUrl(draggedTab.url)) {
      setFormError('Solo puedes fijar páginas web (http/https) en Favoritos.')
      return
    }

    setFormError(null)

    // Si ya existía en favoritos, solo fijar/sacar de grupo y opcionalmente reordenar
    const existing = favorites.find((fav) => doesTabUrlMatchFavorite(draggedTab.url, fav.url))
    let favoriteId = existing?.id ?? null

    if (!favoriteId) {
      const res = await addFavorite({
        title: (draggedTab.title || extractFavoriteDisplayHost(draggedTab.url)).slice(0, 60),
        url: draggedTab.url,
        favicon: draggedTab.favicon
      })
      if (!res.ok || !res.favorite) {
        setFormError(res.error ?? 'No se pudo fijar la pestaña en Favoritos.')
        return
      }
      favoriteId = res.favorite.id
    }

    if (insertRelativeTo && favoriteId && favoriteId !== insertRelativeTo.targetFavId) {
      await reorderFavorite({
        draggedFavoriteId: favoriteId,
        targetFavoriteId: insertRelativeTo.targetFavId,
        position: insertRelativeTo.position
      })
    }

    await moveTab({
      tabId: draggedTab.id,
      targetPinned: true,
      targetGroupId: null,
      targetIndex: 0,
      favoriteId
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setFormError(null)
    if (editingId) {
      const res = await updateFavorite({
        favoriteId: editingId,
        title,
        url
      })
      if (!res.ok) {
        setFormError(res.error ?? 'No se pudo actualizar el favorito.')
        return
      }
      setEditingId(null)
      setIsFormOpen(false)
      return
    }

    const res = await addFavorite({
      title,
      url,
      favicon
    })
    if (!res.ok) {
      setFormError(res.error ?? 'No se pudo guardar el favorito.')
      return
    }
    setTitle('')
    setUrl('')
    setFavicon(null)
    setIsFormOpen(false)
  }

  const handleOpenContextMenu = (
    favorite: FavoriteShortcut,
    event: ReactMouseEvent<HTMLElement>
  ): void => {
    event.preventDefault()
    const menuWidth = 185
    const menuHeight = 130
    const x = Math.min(window.innerWidth - menuWidth - 8, Math.max(8, event.clientX))
    const y = Math.min(window.innerHeight - menuHeight - 8, Math.max(8, event.clientY))
    setContextMenu({ favorite, x, y })
  }

  return (
    <section
      aria-label="Favoritos estilo Arc"
      onDragOver={(e: DragEvent<HTMLElement>) => {
        if (!isExternalTabDrag(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (!isTabDragOver) setIsTabDragOver(true)
      }}
      onDragLeave={(e: DragEvent<HTMLElement>) => {
        const related = e.relatedTarget as Node | null
        if (!related || !e.currentTarget.contains(related)) {
          setIsTabDragOver(false)
          setDropTarget(null)
        }
      }}
      onDrop={(e: DragEvent<HTMLElement>) => {
        if (!isExternalTabDrag(e)) return
        void handleDropDraggedTab(e)
      }}
      className={`shrink-0 select-none border-b border-[#e2e5ec]/80 px-2.5 pt-2.5 pb-2 transition-colors dark:border-[#2a303d]/80 ${
        isTabDragOver
          ? 'bg-[#2563eb]/[0.1] ring-1.5 ring-inset ring-[#2563eb]/60 dark:bg-[#3b82f6]/20 dark:ring-[#60a5fa]/70'
          : draggingExternalTabId !== null
            ? 'bg-[#2563eb]/[0.04] dark:bg-[#3b82f6]/[0.08]'
            : ''
      }`}
    >
      {/* Cabecera micro-compacta */}
      <div className="mb-1.5 flex items-center justify-between gap-1 px-0.5">
        <span className="inline-flex min-w-0 items-center gap-1 text-[10px] font-semibold tracking-wider text-[#64748b] uppercase dark:text-[#94a3b8]">
          <Star className="h-2.5 w-2.5 shrink-0 text-amber-500" aria-hidden="true" />
          <span className="truncate">
            {isTabDragOver
              ? 'Suelta para fijar aquí'
              : workspacesCount > 1 && activeWorkspace
                ? `Favoritos · ${activeWorkspace.name}`
                : 'Favoritos'}
          </span>
        </span>

        <div className="flex items-center gap-1">
          {canPinActiveTab && (
            <button
              type="button"
              onClick={() => void handleQuickAddActiveTab()}
              title="Fijar la pestaña actual en tu cuadrícula de Favoritos (conserva sesión al cerrar)"
              className="inline-flex items-center gap-1 rounded-md bg-[#2563eb]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#1d4ed8] transition-colors hover:bg-[#2563eb]/18 dark:bg-[#3b82f6]/20 dark:text-[#93c5fd] dark:hover:bg-[#3b82f6]/30"
            >
              <Plus className="h-2.5 w-2.5" />
              <span>Actual</span>
            </button>
          )}
          {favorites.length < MAX_FAVORITE_SHORTCUTS && (
            <button
              type="button"
              onClick={openAddManualForm}
              title="Añadir acceso directo favorito (cuadrícula 3×3)"
              aria-label="Añadir favorito"
              className="inline-flex h-5 w-5 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-black/5 hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Plus className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Cuadrícula 3x3 de ventanitas estilo Arc */}
      {favorites.length > 0 ? (
        <div className="grid grid-cols-3 gap-1.5">
          {favorites.map((fav) => {
            const matchingTab = tabByFavoriteId.get(fav.id)
            const isActive = Boolean(matchingTab && matchingTab.id === activeTabId)
            const isOpen = Boolean(matchingTab)
            const isDragging = draggingId === fav.id
            const dropPos = dropTarget?.id === fav.id ? dropTarget.position : null

            return (
              <div
                key={fav.id}
                draggable
                onDragStart={(e: DragEvent<HTMLDivElement>) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData(DESKTOP_FAVORITE_DRAG_MIME, fav.id)
                  setDraggingId(fav.id)
                }}
                onDragEnd={() => {
                  setDraggingId(null)
                  setDropTarget(null)
                }}
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  const externalTab = isExternalTabDrag(e)
                  if (!externalTab && (!draggingId || draggingId === fav.id)) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (externalTab && !isTabDragOver) setIsTabDragOver(true)
                  const rect = e.currentTarget.getBoundingClientRect()
                  const midX = rect.left + rect.width / 2
                  setDropTarget({
                    id: fav.id,
                    position: e.clientX < midX ? 'before' : 'after'
                  })
                }}
                onDragLeave={() => {
                  if (dropTarget?.id === fav.id) setDropTarget(null)
                }}
                onDrop={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault()
                  e.stopPropagation()
                  const pos: DropPosition = dropPos ?? 'after'
                  if (isExternalTabDrag(e)) {
                    void handleDropDraggedTab(e, { targetFavId: fav.id, position: pos })
                    return
                  }
                  const draggedId =
                    e.dataTransfer.getData(DESKTOP_FAVORITE_DRAG_MIME) || draggingId
                  setDraggingId(null)
                  setDropTarget(null)
                  if (draggedId && draggedId !== fav.id) {
                    void reorderFavorite({
                      draggedFavoriteId: draggedId,
                      targetFavoriteId: fav.id,
                      position: pos
                    })
                  }
                }}
                onContextMenu={(e) => handleOpenContextMenu(fav, e)}
                className={`group relative ${isDragging ? 'opacity-40' : ''}`}
              >
                {dropPos === 'before' && (
                  <span className="pointer-events-none absolute top-1 bottom-1 -left-1 z-10 w-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                )}
                {dropPos === 'after' && (
                  <span className="pointer-events-none absolute top-1 -right-1 bottom-1 z-10 w-0.5 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                )}

                <button
                  type="button"
                  onClick={() => void openFavorite({ favoriteId: fav.id })}
                  title={`${fav.title}\n${fav.url}${isOpen ? '\n● Abierta (clic para enfocar)' : '\nClic para abrir (mantiene tu sesión)'}\nClic derecho para editar o quitar`}
                  className={`relative flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 transition-all duration-150 active:scale-[0.97] ${
                    isActive
                      ? 'border-[#2563eb]/55 bg-[#eff5ff] shadow-2xs ring-1 ring-[#2563eb]/30 dark:border-[#3b82f6]/65 dark:bg-[#1d2b47] dark:ring-[#3b82f6]/40'
                      : 'border-[#e2e6ef] bg-white/95 hover:border-[#cbd5e1] hover:bg-white dark:border-[#262d3d] dark:bg-[#1a202e] dark:hover:border-[#374259] dark:hover:bg-[#202738]'
                  }`}
                >
                  {isOpen && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-1.5 left-1.5 h-1.5 w-1.5 rounded-full ${
                        isActive
                          ? 'bg-[#2563eb] dark:bg-[#60a5fa]'
                          : 'bg-emerald-500/80 dark:bg-emerald-400/80'
                      }`}
                    />
                  )}
                  <FavoriteIcon favicon={fav.favicon} title={fav.title} />
                  <span className="w-full truncate text-center text-[9.5px] font-medium text-[#475569] dark:text-[#cbd5e1]">
                    {fav.title}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    void removeFavorite(fav.id)
                  }}
                  title={`Quitar ${fav.title} de Favoritos`}
                  aria-label={`Quitar ${fav.title}`}
                  className="absolute -top-1 -right-1 hidden h-4 w-4 items-center justify-center rounded-full border border-[#dce2ee] bg-white text-[#64748b] shadow-xs hover:text-rose-600 group-hover:flex dark:border-[#334155] dark:bg-[#1e2433] dark:text-[#94a3b8] dark:hover:text-rose-400"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() =>
                slot === 0 && canPinActiveTab ? void handleQuickAddActiveTab() : openAddManualForm()
              }
              title={
                slot === 0 && canPinActiveTab
                  ? 'Fijar pestaña actual o arrastra una pestaña aquí'
                  : 'Añadir acceso directo favorito o arrastra una pestaña aquí'
              }
              className={`flex h-11 flex-col items-center justify-center rounded-xl border border-dashed text-[10px] transition-colors ${
                isTabDragOver
                  ? 'border-[#2563eb] bg-[#eff5ff] text-[#1d4ed8] dark:border-[#60a5fa] dark:bg-[#1d2b47] dark:text-[#93c5fd]'
                  : 'border-[#d6dce8] bg-white/50 text-[#94a3b8] hover:border-[#2563eb]/45 hover:bg-white hover:text-[#2563eb] dark:border-[#2a3142] dark:bg-[#171c27]/60 dark:text-[#64748b] dark:hover:border-[#3b82f6]/50 dark:hover:text-[#93c5fd]'
              }`}
            >
              <Plus className="h-3.5 w-3.5 opacity-75" />
            </button>
          ))}
        </div>
      )}

      {/* Formulario inline para crear o editar favorito */}
      {isFormOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-2 space-y-1.5 rounded-xl border border-[#dfe4ee] bg-white p-2 shadow-xs dark:border-[#2a303d] dark:bg-[#1a202e]"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nombre (ej. Correo, Calendar...)"
            maxLength={60}
            required
            autoFocus
            className="w-full select-text rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2 py-1 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://outlook.office.com/..."
            required
            className="w-full select-text rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2 py-1 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />
          {formError && (
            <p className="text-[10.5px] font-medium text-rose-600 dark:text-rose-400">{formError}</p>
          )}
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false)
                setEditingId(null)
                setFormError(null)
              }}
              className="rounded px-2 py-0.5 text-[11px] text-[#64748b] hover:bg-black/5 dark:text-[#94a3b8]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#1d4ed8]"
            >
              <Check className="h-3 w-3" />
              <span>{editingId ? 'Guardar' : 'Fijar'}</span>
            </button>
          </div>
        </form>
      )}

      {formError && !isFormOpen && (
        <p className="mt-1 px-1 text-[10.5px] font-medium text-rose-600 dark:text-rose-400">
          {formError}
        </p>
      )}

      {/* Menú contextual (clic derecho sobre una ventanita favorita) */}
      {contextMenu && (
        <div
          role="menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-44 overflow-hidden rounded-xl border border-[#d6dbe5] bg-white py-1 text-xs shadow-xl dark:border-[#2e3545] dark:bg-[#191e29]"
        >
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.favorite
              setContextMenu(null)
              void openFavorite({ favoriteId: target.id, forceNewTab: true })
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
            <span>Abrir en otra pestaña</span>
          </button>
          {(() => {
            const openTab = tabByFavoriteId.get(contextMenu.favorite.id)
            if (!openTab) return null
            return (
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null)
                  void closeTab(openTab.id)
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
              >
                <Power className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                <span>Cerrar pestaña (liberar RAM)</span>
              </button>
            )
          })()}
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.favorite
              setContextMenu(null)
              openEditForm(target)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
          >
            <Pencil className="h-3.5 w-3.5 text-[#64748b]" />
            <span>Editar favorito</span>
          </button>
          <div className="my-1 border-t border-[#e2e5ec] dark:border-[#2a303d]" />
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.favorite
              setContextMenu(null)
              void removeFavorite(target.id)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Quitar de Favoritos</span>
          </button>
        </div>
      )}
    </section>
  )
}
