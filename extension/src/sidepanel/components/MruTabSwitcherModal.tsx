import { useEffect, useMemo, useState, type JSX } from 'react'
import { ArrowLeftRight, Globe, Keyboard, Moon, Pin, Volume2, X } from 'lucide-react'
import { CHROME_GROUP_COLOR_HEX } from '../../types/extension'
import { orderTabsByMru } from '../../services/mruHistory'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'

function extractHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname || rawUrl
  } catch {
    return rawUrl || 'Nueva pestaña'
  }
}

export function MruTabSwitcherModal(): JSX.Element | null {
  const isOpen = useNexoExtensionStore((s) => s.isMruSwitcherOpen)
  const setOpen = useNexoExtensionStore((s) => s.setMruSwitcherOpen)
  const tabs = useNexoExtensionStore((s) => s.tabs)
  const groups = useNexoExtensionStore((s) => s.groups)
  const mruTabIds = useNexoExtensionStore((s) => s.mruTabIds)
  const thumbnailsByTabId = useNexoExtensionStore((s) => s.thumbnailsByTabId)
  const mruStepTick = useNexoExtensionStore((s) => s.mruStepTick)
  const activateTab = useNexoExtensionStore((s) => s.activateTab)
  const closeTab = useNexoExtensionStore((s) => s.closeTab)
  const openShortcutsSettings = useNexoExtensionStore((s) => s.openShortcutsSettings)

  const orderedTabs = useMemo(() => orderTabsByMru(tabs, mruTabIds), [tabs, mruTabIds])
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])

  // Preselecciona la posición 1 (última pestaña usada antes de la actual, igual que Alt+Tab / Ctrl+Tab)
  const [selectedIndex, setSelectedIndex] = useState(orderedTabs.length >= 2 ? 1 : 0)

  useEffect(() => {
    if (isOpen) {
      setSelectedIndex(orderedTabs.length >= 2 ? 1 : 0)
    }
  }, [isOpen, orderedTabs.length])

  // Si se vuelve a pulsar Alt+Shift+Q con el selector abierto, avanza a la siguiente miniatura
  useEffect(() => {
    if (isOpen && mruStepTick > 0 && orderedTabs.length > 0) {
      setSelectedIndex((prev) => (prev + 1) % orderedTabs.length)
    }
  }, [mruStepTick, isOpen, orderedTabs.length])

  useEffect(() => {
    if (!isOpen) return

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        return
      }
      if (orderedTabs.length === 0) return

      if (
        event.key === 'ArrowRight' ||
        event.key === 'ArrowDown' ||
        (event.key === 'Tab' && !event.shiftKey)
      ) {
        event.preventDefault()
        setSelectedIndex((prev) => (prev + 1) % orderedTabs.length)
        return
      }
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowUp' ||
        (event.key === 'Tab' && event.shiftKey)
      ) {
        event.preventDefault()
        setSelectedIndex((prev) => (prev - 1 + orderedTabs.length) % orderedTabs.length)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        const target = orderedTabs[selectedIndex]
        if (target) {
          setOpen(false)
          void activateTab(target.id)
        }
        return
      }
      if (event.key === 'Delete') {
        event.preventDefault()
        const target = orderedTabs[selectedIndex]
        if (target) {
          void closeTab(target.id)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, orderedTabs, selectedIndex, setOpen, activateTab, closeTab])

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selector visual MRU de pestañas"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-2 pt-6 backdrop-blur-[2px] select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full flex-col overflow-hidden rounded-2xl border border-[#d6dbe5] bg-white shadow-2xl dark:border-[#2e3545] dark:bg-[#161a24]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#e2e5ec] px-3 py-2 dark:border-[#242936]">
          <div className="flex items-center gap-1.5">
            <ArrowLeftRight className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
            <span className="text-xs font-semibold text-[#111827] dark:text-[#f8fafc]">
              Pestañas recientes
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-[#64748b] dark:text-[#94a3b8]">
            <span>
              <kbd className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">Alt+Q</kbd> salto ·{' '}
              <kbd className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">Alt+Shift+Q</kbd>
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Cerrar selector"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Cuadrícula visual con miniaturas reales (ventanas pequeñas) */}
        <div className="nexo-scrollbar grid flex-1 grid-cols-2 gap-2 overflow-y-auto p-2.5">
          {orderedTabs.length === 0 ? (
            <div className="col-span-2 px-3 py-6 text-center text-xs text-[#64748b] dark:text-[#94a3b8]">
              No hay pestañas abiertas.
            </div>
          ) : (
            orderedTabs.map((tab, idx) => {
              const isSelected = idx === selectedIndex
              const group = tab.groupId >= 0 ? groupById.get(tab.groupId) : undefined
              const thumb = thumbnailsByTabId[tab.id] ?? null

              return (
                <div
                  key={tab.id}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`group relative flex flex-col overflow-hidden rounded-xl border transition-all ${
                    isSelected
                      ? 'border-[#2563eb] bg-[#2563eb]/8 ring-2 ring-[#2563eb]/35 dark:border-[#60a5fa] dark:bg-[#3b82f6]/15'
                      : 'border-[#e2e5ec] bg-[#f8f9fb] hover:border-[#cbd5e1] dark:border-[#242936] dark:bg-[#11141d] dark:hover:border-[#334155]'
                  }`}
                >
                  {/* Miniatura de ventana (16:10) */}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      void activateTab(tab.id)
                    }}
                    className="flex flex-1 flex-col text-left"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[#e2e5ec]/70 bg-[#eef2f7] dark:border-[#242936] dark:bg-[#0d1017]">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={tab.title}
                          className="h-full w-full object-cover object-top"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center">
                          {tab.favicon ? (
                            <img
                              src={tab.favicon}
                              alt=""
                              className="h-7 w-7 rounded-md object-contain shadow-xs"
                            />
                          ) : (
                            <Globe className="h-6 w-6 text-[#94a3b8]" />
                          )}
                          <span className="max-w-full truncate text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                            {extractHost(tab.url)}
                          </span>
                        </div>
                      )}

                      {/* Etiqueta de orden MRU */}
                      <span
                        className={`absolute top-1 left-1 rounded px-1.5 py-0.5 text-[9.5px] font-semibold shadow-xs backdrop-blur-xs ${
                          idx === 0
                            ? 'bg-[#2563eb]/90 text-white'
                            : idx === 1
                              ? 'bg-emerald-600/90 text-white'
                              : 'bg-black/65 text-white'
                        }`}
                      >
                        {idx === 0 ? 'Actual' : idx === 1 ? 'Anterior' : `#${idx + 1}`}
                      </span>

                      {group && (
                        <span
                          className="absolute bottom-1 left-1 inline-flex max-w-[85%] items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[9.5px] font-medium text-white backdrop-blur-xs"
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: CHROME_GROUP_COLOR_HEX[group.color] }}
                          />
                          <span className="truncate">{group.title || 'Colección'}</span>
                        </span>
                      )}
                    </div>

                    {/* Título e íconos */}
                    <div className="flex items-center gap-1.5 px-2 py-1.5">
                      {tab.favicon ? (
                        <img
                          src={tab.favicon}
                          alt=""
                          className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                        />
                      ) : (
                        <Globe className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                      )}
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[#111827] dark:text-[#f3f4f6]">
                        {tab.title}
                      </span>
                      {tab.pinned && <Pin className="h-3 w-3 shrink-0 text-[#64748b]" />}
                      {tab.audible && <Volume2 className="h-3 w-3 shrink-0 text-[#2563eb]" />}
                      {tab.discarded && <Moon className="h-3 w-3 shrink-0 text-emerald-600" />}
                    </div>
                  </button>

                  {/* Botón cerrar en hover */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void closeTab(tab.id)
                    }}
                    title="Cerrar esta pestaña"
                    className="absolute top-1 right-1 rounded-md bg-black/65 p-0.5 text-white opacity-0 transition-opacity hover:bg-rose-600 group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#e2e5ec] px-3 py-1.5 text-[10px] text-[#64748b] dark:border-[#242936] dark:text-[#94a3b8]">
          <span>Tab / flechas · Enter abrir · Supr cerrar</span>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              void openShortcutsSettings()
            }}
            className="inline-flex items-center gap-1 font-medium text-[#2563eb] hover:underline dark:text-[#60a5fa]"
          >
            <Keyboard className="h-3 w-3" />
            <span>Atajos</span>
          </button>
        </div>
      </div>
    </div>
  )
}
