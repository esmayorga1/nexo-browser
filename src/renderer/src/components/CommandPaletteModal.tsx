import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import {
  Code2,
  Download,
  FolderPlus,
  Moon,
  PanelRight,
  Plus,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Wrench,
  Zap
} from 'lucide-react'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import {
  filterPaletteItems,
  type PaletteSearchItem
} from '@shared/commandPaletteSearch'

interface ExecutablePaletteItem extends PaletteSearchItem {
  run: () => Promise<void> | void
}

function getHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).host || rawUrl
  } catch {
    return rawUrl
  }
}

export function CommandPaletteModal(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const closeCommandPalette = useBrowserStore((state) => state.closeCommandPalette)
  const createTab = useBrowserStore((state) => state.createTab)
  const reopenClosedTab = useBrowserStore((state) => state.reopenClosedTab)
  const toggleSidePanel = useBrowserStore((state) => state.toggleSidePanel)
  const suspendInactiveTabs = useBrowserStore((state) => state.suspendInactiveTabs)
  const toggleTheme = useBrowserStore((state) => state.toggleTheme)
  const openHubModal = useBrowserStore((state) => state.openHubModal)
  const openExtensionsModal = useBrowserStore((state) => state.openExtensionsModal)
  const openSaveToolModal = useBrowserStore((state) => state.openSaveToolModal)
  const setCreateCollectionOpen = useBrowserStore((state) => state.setCreateCollectionOpen)
  const toggleSidebar = useBrowserStore((state) => state.toggleSidebar)
  const toggleActiveTabDevTools = useBrowserStore((state) => state.toggleActiveTabDevTools)
  const clearBrowsingData = useBrowserStore((state) => state.clearBrowsingData)

  const [query, setQuery] = useState<string>('')
  const [selectedIndex, setSelectedIndex] = useState<number>(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const allItems = useMemo<ExecutablePaletteItem[]>(() => {
    const items: ExecutablePaletteItem[] = []
    if (!snapshot) return items

    // 1. Únicamente Herramientas guardadas
    const toolCatById = new Map(snapshot.tools.categories.map((cat) => [cat.id, cat]))
    for (const tool of snapshot.tools.items) {
      const cat = toolCatById.get(tool.categoryId)
      items.push({
        id: `tool:${tool.id}`,
        category: 'tool',
        title: tool.name,
        subtitle: tool.description || getHost(tool.url),
        keywords: `${tool.url} ${tool.description} ${cat?.name ?? ''} herramienta tool`,
        badge: cat?.name,
        accentColor: cat?.color,
        favicon: tool.favicon,
        run: async () => {
          await createTab(tool.url)
        }
      })
    }

    // 2. Comandos esenciales y guía rápida de cómo usarlos
    items.push(
      {
        id: 'action:tools-library',
        category: 'action',
        title: 'Abrir biblioteca de Herramientas',
        subtitle: `Usa Alt+H para gestionar tus ${snapshot.tools.items.length} herramientas guardadas`,
        keywords: 'herramientas biblioteca tools categorias alt h comando',
        shortcut: 'Alt+H',
        run: async () => {
          await openHubModal('tools')
        }
      },
      {
        id: 'action:save-current-tool',
        category: 'action',
        title: 'Guardar página actual en Herramientas',
        subtitle: 'Añade la página abierta a una categoría de tu biblioteca',
        keywords: 'guardar herramienta agregar tool pagina actual comando',
        run: async () => {
          await openSaveToolModal()
        }
      },
      {
        id: 'action:new-tab',
        category: 'action',
        title: 'Abrir nueva pestaña',
        subtitle: 'Usa Ctrl+T para abrir una pestaña nueva en el espacio activo',
        keywords: 'nueva pestaña tab ctrl t comando',
        shortcut: 'Ctrl+T',
        run: async () => {
          await createTab()
        }
      },
      {
        id: 'action:new-collection',
        category: 'action',
        title: 'Crear nueva colección',
        subtitle: 'Usa Alt+G para organizar pestañas en una colección con nombre y color',
        keywords: 'nueva coleccion crear grupo carpeta alt g comando',
        shortcut: 'Alt+G',
        run: async () => {
          if (!snapshot.isSidebarOpen) {
            await toggleSidebar()
          }
          setCreateCollectionOpen(true)
        }
      },
      {
        id: 'action:reopen-tab',
        category: 'action',
        title: 'Reabrir última pestaña cerrada',
        subtitle: 'Usa Ctrl+Shift+T para recuperar la última pestaña cerrada',
        keywords: 'reabrir cerrada restaurar ctrl shift t comando',
        shortcut: 'Ctrl+Shift+T',
        run: async () => {
          await reopenClosedTab()
        }
      },
      {
        id: 'action:side-panel',
        category: 'action',
        title: snapshot.sidePanel.isOpen
          ? 'Cerrar panel lateral de IA / productividad'
          : 'Abrir panel lateral de IA / productividad',
        subtitle: 'Usa Ctrl+Shift+A para abrir Gemini, ChatGPT o Notion en vista dividida',
        keywords: 'ia ai gemini chatgpt claude notion panel lateral split ctrl shift a comando',
        shortcut: 'Ctrl+Shift+A',
        run: async () => {
          await toggleSidePanel()
        }
      },
      {
        id: 'action:suspend-inactive',
        category: 'action',
        title: 'Suspender pestañas inactivas para ahorrar memoria',
        subtitle: `${snapshot.memoryStats.liveViewsCount} activas en RAM · ${snapshot.memoryStats.suspendedCount} suspendidas`,
        keywords: 'memoria ram rendimiento suspender pausar ahorrar comando',
        run: async () => {
          await suspendInactiveTabs()
        }
      },
      {
        id: 'action:devtools',
        category: 'action',
        title: 'Inspeccionar página / Abrir consola (DevTools)',
        subtitle: 'Usa F12 para abrir Elementos, Consola y Red de la pestaña activa',
        keywords: 'inspeccionar consola devtools debug f12 desarrollador comando',
        shortcut: 'F12',
        run: async () => {
          await toggleActiveTabDevTools(false)
        }
      },
      {
        id: 'action:downloads',
        category: 'action',
        title: 'Abrir descargas',
        subtitle: 'Usa Ctrl+J para consultar tus archivos descargados',
        keywords: 'descargas archivos ctrl j comando',
        shortcut: 'Ctrl+J',
        run: async () => {
          await openHubModal('downloads')
        }
      },
      {
        id: 'action:extensions',
        category: 'action',
        title: 'Gestionar extensiones de Chrome',
        subtitle: 'Administra tus extensiones instaladas en Nexo',
        keywords: 'extensiones bitwarden notion chrome comando',
        run: async () => {
          await openExtensionsModal()
        }
      },
      {
        id: 'action:clear-cache',
        category: 'action',
        title: 'Borrar caché del perfil activo ahora',
        subtitle: 'Libera archivos temporales sin cerrar tus sesiones',
        keywords: 'cache limpiar borrar datos temporales privacidad comando',
        run: async () => {
          await clearBrowsingData({
            cache: true,
            cookies: false,
            siteStorage: false,
            history: false
          })
        }
      },
      {
        id: 'action:theme',
        category: 'action',
        title: snapshot.theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro',
        subtitle: 'Alterna la apariencia visual del navegador',
        keywords: 'tema claro oscuro apariencia comando',
        run: async () => {
          await toggleTheme()
        }
      }
    )

    return items
  }, [
    snapshot,
    createTab,
    reopenClosedTab,
    setCreateCollectionOpen,
    toggleSidebar,
    toggleSidePanel,
    suspendInactiveTabs,
    toggleTheme,
    openHubModal,
    openExtensionsModal,
    openSaveToolModal,
    toggleActiveTabDevTools,
    clearBrowsingData
  ])

  const filteredItems = useMemo<ExecutablePaletteItem[]>(() => {
    return filterPaletteItems(allItems, query, 30)
  }, [allItems, query])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const selectedEl = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-index="${selectedIndex}"]`
    )
    selectedEl?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  const executeItem = async (item: ExecutablePaletteItem | undefined): Promise<void> => {
    if (!item) return
    await closeCommandPalette()
    await item.run()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      void closeCommandPalette()
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelectedIndex((prev) =>
        filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length
      )
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelectedIndex((prev) =>
        filteredItems.length === 0
          ? 0
          : (prev - 1 + filteredItems.length) % filteredItems.length
      )
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      void executeItem(filteredItems[selectedIndex] ?? filteredItems[0])
    }
  }

  const renderIcon = (item: ExecutablePaletteItem): JSX.Element => {
    if (item.category === 'tool') {
      if (item.favicon) {
        return (
          <img
            src={item.favicon}
            alt=""
            className="h-4 w-4 shrink-0 rounded-xs object-contain"
          />
        )
      }
      return <Wrench className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:side-panel') {
      return <PanelRight className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:suspend-inactive') {
      return <Zap className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
    }
    if (item.id === 'action:new-tab') {
      return <Plus className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:new-collection') {
      return <FolderPlus className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:reopen-tab') {
      return <RotateCcw className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.id === 'action:devtools') {
      return <Code2 className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:clear-cache') {
      return <Trash2 className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
    }
    if (item.id === 'action:tools-library' || item.id === 'action:save-current-tool') {
      return <Wrench className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:extensions') {
      return <Puzzle className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.id === 'action:downloads') {
      return <Download className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.id === 'action:theme') {
      return snapshot?.theme === 'dark' ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 shrink-0 text-[#64748b]" />
      )
    }
    return <Sparkles className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de herramientas y comandos"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          void closeCommandPalette()
        }
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0f172a]/45 px-4 pt-[12vh] backdrop-blur-xs"
    >
      <div className="flex max-h-[70vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-[#dce2ee] bg-[#ffffff] shadow-[0_24px_64px_rgba(15,23,42,0.28)] dark:border-[#2a3142] dark:bg-[#171b26] dark:shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
        {/* Buscador superior */}
        <div className="flex items-center gap-2.5 border-b border-[#e4e8f1] px-4 py-3 dark:border-[#262d3d]">
          <Search
            className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Buscar herramientas o comandos..."
            aria-label="Buscar herramientas o comandos"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[#0f172a] placeholder-[#94a3b8] outline-none dark:text-[#f8fafc] dark:placeholder-[#64748b]"
          />
          <kbd className="shrink-0 rounded-md border border-[#e2e5ec] bg-[#f6f8fc] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#64748b] dark:border-[#2f374a] dark:bg-[#1e2433] dark:text-[#94a3b8]">
            Esc
          </kbd>
        </div>

        {/* Lista de resultados (únicamente Herramientas y Comandos) */}
        <div
          ref={listRef}
          role="listbox"
          aria-label="Herramientas y comandos"
          className="nexo-scrollbar flex-1 space-y-0.5 overflow-y-auto p-2"
        >
          {filteredItems.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-[#64748b] dark:text-[#94a3b8]">
              Sin herramientas ni comandos para «{query}».
            </div>
          ) : (
            filteredItems.map((item, index) => {
              const isSelected = index === selectedIndex
              const prevCategory = index > 0 ? filteredItems[index - 1].category : null
              const showSectionHeader = index === 0 || prevCategory !== item.category
              const sectionTitle = item.category === 'tool' ? 'Herramientas' : 'Comandos y atajos'

              return (
                <div key={item.id}>
                  {showSectionHeader && (
                    <div
                      className={`px-3 pb-1 text-[10.5px] font-semibold tracking-wide text-[#64748b] uppercase dark:text-[#94a3b8] ${
                        index === 0 ? 'pt-1' : 'mt-2 border-t border-[#e4e8f1] pt-2 dark:border-[#262d3d]'
                      }`}
                    >
                      {sectionTitle}
                    </div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-palette-index={index}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => void executeItem(item)}
                    className={[
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                      isSelected
                        ? 'bg-[#eff4ff] text-[#0f172a] dark:bg-[#2563eb]/20 dark:text-[#f8fafc]'
                        : 'text-[#334155] hover:bg-[#f5f7fb] dark:text-[#cbd5e1] dark:hover:bg-[#1f2536]'
                    ].join(' ')}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f1f4f9] dark:bg-[#222839]">
                      {renderIcon(item)}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium">{item.title}</span>
                        {item.badge && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e8edf6] px-2 py-0.5 text-[10px] font-medium text-[#475569] dark:bg-[#262e42] dark:text-[#94a3b8]">
                            {item.accentColor && (
                              <span
                                aria-hidden="true"
                                style={{ backgroundColor: item.accentColor }}
                                className="h-1.5 w-1.5 rounded-full"
                              />
                            )}
                            {item.badge}
                          </span>
                        )}
                      </span>
                      {item.subtitle && (
                        <span className="block truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                          {item.subtitle}
                        </span>
                      )}
                    </span>

                    {item.shortcut && (
                      <kbd className="shrink-0 rounded border border-[#dce2ee] bg-[#ffffff] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#64748b] dark:border-[#323b50] dark:bg-[#141824] dark:text-[#94a3b8]">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                </div>
              )
            })
          )}
        </div>

        {/* Pie de guía */}
        <div className="flex items-center justify-between border-t border-[#e4e8f1] bg-[#f8f9fc] px-4 py-2 text-[11px] text-[#64748b] dark:border-[#262d3d] dark:bg-[#131722] dark:text-[#94a3b8]">
          <span>Navega con ↑↓ y ejecuta con Enter</span>
          <span className="font-medium">Ctrl + K</span>
        </div>
      </div>
    </div>
  )
}
