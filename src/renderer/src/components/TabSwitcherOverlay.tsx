import { useEffect, useRef, type JSX, type MouseEvent } from 'react'
import { Compass, Globe, Pin, X } from 'lucide-react'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

function extractDisplayHost(rawUrl: string, isInternal: boolean): string {
  if (isInternal) return 'nexo://newtab'
  try {
    const parsed = new URL(rawUrl)
    return parsed.host || rawUrl
  } catch {
    return rawUrl
  }
}

function getGridClass(columns: number): string {
  if (columns <= 1) return 'grid-cols-1 max-w-[300px] mx-auto'
  if (columns === 2) return 'grid-cols-2 max-w-[600px] mx-auto'
  if (columns === 3) return 'grid-cols-3 max-w-[880px] mx-auto'
  return 'grid-cols-4'
}

export function TabSwitcherOverlay(): JSX.Element | null {
  const tabSwitcher = useBrowserStore((state) => state.tabSwitcher)
  const activeWorkspace = useBrowserStore((state) => state.snapshot?.activeWorkspace ?? null)
  const selectTabSwitcherItem = useBrowserStore((state) => state.selectTabSwitcherItem)
  const commitTabSwitcher = useBrowserStore((state) => state.commitTabSwitcher)
  const cancelTabSwitcher = useBrowserStore((state) => state.cancelTabSwitcher)
  const closeTabFromSwitcher = useBrowserStore((state) => state.closeTabFromSwitcher)

  const selectedCardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!tabSwitcher.isOpen) {
      return
    }
    selectedCardRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth'
    })
  }, [tabSwitcher.isOpen, tabSwitcher.selectedIndex])

  // Respaldo en renderer para detectar al instante cuando se suelta Ctrl / Meta
  useEffect(() => {
    if (!tabSwitcher.isOpen) {
      return
    }
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (event.key === 'Control' || event.key === 'Meta') {
        void commitTabSwitcher()
      }
    }
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [tabSwitcher.isOpen, commitTabSwitcher])

  if (!tabSwitcher.isOpen || tabSwitcher.items.length === 0) {
    return null
  }

  const selectedItem =
    tabSwitcher.items[tabSwitcher.selectedIndex] ?? tabSwitcher.items[0] ?? null

  const handleCloseClick = (event: MouseEvent<HTMLButtonElement>, tabId: string): void => {
    event.stopPropagation()
    void closeTabFromSwitcher(tabId)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selector visual de pestañas"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          void cancelTabSwitcher()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden p-6 select-none"
    >
      {/* Fondo difuminado de la página activa (evita parpadeo al desacoplar WebContentsView) */}
      {tabSwitcher.backdropDataUrl && (
        <img
          src={tabSwitcher.backdropDataUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover object-top opacity-30 blur-md"
        />
      )}

      {/* Velo oscuro translúcido */}
      <div
        aria-hidden="true"
        onMouseDown={() => void cancelTabSwitcher()}
        className="absolute inset-0 bg-[#0b0e14]/65 backdrop-blur-xs"
      />

      {/* Panel central estilo Alt+Tab de Windows */}
      <div
        className="relative z-10 flex max-h-[82vh] w-full max-w-[1060px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#1b1f28]/95 shadow-[0_24px_70px_rgba(0,0,0,0.68)] backdrop-blur-xl"
      >
        {/* Cabecera compacta */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-[13px] font-semibold tracking-tight text-white">
              Cambiar de pestaña
            </span>
            {activeWorkspace && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/6 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: activeWorkspace.color }}
                  className="h-2 w-2 rounded-full"
                />
                <span className="truncate max-w-[160px]">{activeWorkspace.name}</span>
              </span>
            )}
            <span className="text-[11px] text-slate-400">
              {tabSwitcher.items.length === 1
                ? '1 pestaña'
                : `${tabSwitcher.items.length} pestañas`}
            </span>
          </div>

          <span className="shrink-0 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300">
            Ctrl + Tab
          </span>
        </div>

        {/* Cuadrícula de pestañas con miniaturas reales */}
        <div className="nexo-scrollbar overflow-y-auto p-4">
          <div className={`grid gap-3 ${getGridClass(tabSwitcher.columns)}`}>
            {tabSwitcher.items.map((item, index) => {
              const isSelected = index === tabSwitcher.selectedIndex
              const host = extractDisplayHost(item.url, item.isInternal)

              return (
                <div
                  key={item.id}
                  ref={isSelected ? selectedCardRef : null}
                  role="button"
                  tabIndex={-1}
                  aria-label={`Cambiar a ${item.title}`}
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => void selectTabSwitcherItem(item.id)}
                  className={[
                    'group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border p-2 transition-all duration-100',
                    isSelected
                      ? 'border-white bg-white/12 ring-2 ring-white/85 shadow-[0_10px_28px_rgba(0,0,0,0.48)]'
                      : 'border-white/10 bg-white/[0.04] hover:border-white/30 hover:bg-white/[0.08]'
                  ].join(' ')}
                >
                  {/* Barra superior de la tarjeta: favicon + título + grupo/pin + cerrar */}
                  <div className="mb-2 flex items-center gap-1.5 px-0.5">
                    {item.isInternal ? (
                      <Compass
                        className="h-3.5 w-3.5 shrink-0 text-blue-400"
                        aria-hidden="true"
                      />
                    ) : item.favicon ? (
                      <img
                        src={item.favicon}
                        alt=""
                        draggable={false}
                        className="h-3.5 w-3.5 shrink-0 rounded-[3px] object-contain"
                      />
                    ) : (
                      <Globe
                        className="h-3.5 w-3.5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    )}

                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white">
                      {item.title}
                    </span>

                    {item.isPinned && (
                      <Pin
                        className="h-3 w-3 shrink-0 text-slate-300"
                        aria-label="Pestaña fijada"
                      />
                    )}

                    {item.groupColor && item.groupName && (
                      <span
                        title={`Grupo: ${item.groupName}`}
                        style={{ backgroundColor: item.groupColor }}
                        className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/30"
                      />
                    )}

                    <button
                      type="button"
                      onClick={(event) => handleCloseClick(event, item.id)}
                      aria-label={`Cerrar pestaña ${item.title}`}
                      title="Cerrar pestaña"
                      className={[
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-rose-500/80 hover:text-white',
                        isSelected
                          ? 'opacity-90'
                          : 'opacity-0 group-hover:opacity-100'
                      ].join(' ')}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Miniatura visual de la página */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-white/10 bg-[#10131a]">
                    {item.thumbnailDataUrl ? (
                      <img
                        src={item.thumbnailDataUrl}
                        alt=""
                        draggable={false}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1f2636] to-[#131722] px-3 text-center">
                        {item.isInternal ? (
                          <Compass
                            className="h-8 w-8 text-blue-400/90"
                            aria-hidden="true"
                          />
                        ) : item.favicon ? (
                          <img
                            src={item.favicon}
                            alt=""
                            draggable={false}
                            className="h-8 w-8 rounded-md object-contain"
                          />
                        ) : (
                          <Globe
                            className="h-8 w-8 text-slate-400/80"
                            aria-hidden="true"
                          />
                        )}
                        <span className="max-w-full truncate text-[11px] font-medium text-slate-300">
                          {host}
                        </span>
                        {item.isPendingRestore && (
                          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                            Pendiente de cargar
                          </span>
                        )}
                      </div>
                    )}

                    {/* Etiqueta sutil para la pestaña actual (posición 0 MRU) */}
                    {index === 0 && (
                      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-200 backdrop-blur-xs">
                        Actual
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Pie: detalles de la pestaña resaltada + guía rápida de teclado */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-black/25 px-5 py-2.5 text-[11px]">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {selectedItem && (
              <>
                <span className="truncate font-medium text-white">
                  {selectedItem.title}
                </span>
                <span className="hidden truncate text-slate-400 sm:inline">
                  — {extractDisplayHost(selectedItem.url, selectedItem.isInternal)}
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 text-slate-300">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-sans text-[10px] text-white">
                Tab
              </kbd>
              <span>mover</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-sans text-[10px] text-white">
                ←↑↓→
              </kbd>
              <span>navegar</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-sans text-[10px] text-white">
                Soltar Ctrl
              </kbd>
              <span>abrir</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-sans text-[10px] text-white">
                Esc
              </kbd>
              <span>cancelar</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
