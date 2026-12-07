import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import {
  Bookmark,
  Clock,
  Code2,
  Compass,
  Download,
  Eye,
  EyeOff,
  Globe,
  Layers,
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

const CATEGORY_LABELS: Record<PaletteSearchItem['category'], string> = {
  tab: 'Pestaña',
  group: 'Colección',
  workspace: 'Espacio',
  bookmark: 'Favorito',
  tool: 'Herramienta',
  history: 'Historial',
  action: 'Acción'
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
  const historyEntries = useBrowserStore((state) => state.historyEntries)
  const closeCommandPalette = useBrowserStore((state) => state.closeCommandPalette)
  const activateTab = useBrowserStore((state) => state.activateTab)
  const createTab = useBrowserStore((state) => state.createTab)
  const reopenClosedTab = useBrowserStore((state) => state.reopenClosedTab)
  const updateGroup = useBrowserStore((state) => state.updateGroup)
  const switchWorkspace = useBrowserStore((state) => state.switchWorkspace)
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

    const groupById = new Map(snapshot.groups.map((g) => [g.id, g]))
    const hiddenGroups = snapshot.groups.filter((g) => g.isHidden)

    // 1. Pestañas abiertas (incluyendo las de colecciones ocultas)
    for (const tab of snapshot.tabs) {
      const group = tab.groupId ? groupById.get(tab.groupId) : undefined
      const badgeParts: string[] = []
      if (tab.id === snapshot.activeTabId) badgeParts.push('Activa')
      if (group?.isHidden) badgeParts.push(`Oculta: ${group.name}`)
      else if (group) badgeParts.push(group.name)
      if (tab.isSuspended) badgeParts.push('Suspendida')

      items.push({
        id: `tab:${tab.id}`,
        category: 'tab',
        title: tab.title,
        subtitle: tab.isInternal ? 'nexo://newtab' : getHost(tab.url),
        keywords: `${tab.url} ${group?.name ?? ''} pestaña tab`,
        badge: badgeParts.join(' · ') || undefined,
        accentColor: group?.color,
        favicon: tab.favicon,
        run: async () => {
          if (group?.isHidden) {
            await updateGroup({ groupId: group.id, isHidden: false, isCollapsed: false })
          }
          await activateTab(tab.id)
        }
      })
    }

    // 2. Colecciones (mostrar si está oculta, u ocultar si está visible)
    for (const group of snapshot.groups) {
      const tabCount = snapshot.tabs.filter((t) => !t.isPinned && t.groupId === group.id).length
      items.push({
        id: `group:${group.id}`,
        category: 'group',
        title: group.isHidden
          ? `Mostrar colección "${group.name}"`
          : `Ocultar colección "${group.name}"`,
        subtitle: `${tabCount} ${tabCount === 1 ? 'pestaña' : 'pestañas'}`,
        keywords: `coleccion grupo ${group.name} ${group.isHidden ? 'recuperar mostrar' : 'ocultar'}`,
        badge: group.isHidden ? 'Oculta' : 'Visible',
        accentColor: group.color,
        run: async () => {
          await updateGroup({
            groupId: group.id,
            isHidden: !group.isHidden,
            ...(group.isHidden ? { isCollapsed: false } : {})
          })
        }
      })
    }

    // 3. Acciones rápidas del navegador
    items.push({
      id: 'action:side-panel',
      category: 'action',
      title: snapshot.sidePanel.isOpen
        ? 'Cerrar panel lateral de IA / productividad'
        : 'Abrir panel lateral de IA / productividad (Gemini, ChatGPT, Notion)',
      subtitle: 'Vista dividida al lado de tu pestaña principal',
      keywords: 'ia ai gemini chatgpt claude notion panel lateral split',
      shortcut: 'Ctrl+Shift+A',
      run: async () => {
        await toggleSidePanel()
      }
    })

    items.push({
      id: 'action:suspend-inactive',
      category: 'action',
      title: 'Suspender pestañas inactivas para ahorrar memoria',
      subtitle: `${snapshot.memoryStats.liveViewsCount} activas en RAM · ${snapshot.memoryStats.suspendedCount} suspendidas`,
      keywords: 'memoria ram rendimiento suspender pausar ahorrar',
      run: async () => {
        await suspendInactiveTabs()
      }
    })

    if (hiddenGroups.length > 0) {
      items.push({
        id: 'action:show-all-groups',
        category: 'action',
        title: `Mostrar todas las colecciones ocultas (${hiddenGroups.length})`,
        subtitle: hiddenGroups.map((g) => g.name).join(', '),
        keywords: 'mostrar recuperar todas colecciones grupos ocultas',
        run: async () => {
          for (const g of hiddenGroups) {
            await updateGroup({ groupId: g.id, isHidden: false })
          }
        }
      })
    }

    items.push(
      {
        id: 'action:new-tab',
        category: 'action',
        title: 'Abrir nueva pestaña',
        keywords: 'nueva pestaña tab',
        shortcut: 'Ctrl+T',
        run: async () => {
          await createTab()
        }
      },
      {
        id: 'action:new-collection',
        category: 'action',
        title: 'Crear nueva colección',
        subtitle: 'Organiza pestañas en una colección con nombre y color',
        keywords: 'nueva coleccion crear grupo carpeta alt g',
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
        keywords: 'reabrir cerrada restaurar',
        shortcut: 'Ctrl+Shift+T',
        run: async () => {
          await reopenClosedTab()
        }
      },
      {
        id: 'action:tools-library',
        category: 'action',
        title: 'Abrir biblioteca de Herramientas',
        subtitle: `${snapshot.tools.items.length} ${snapshot.tools.items.length === 1 ? 'herramienta guardada' : 'herramientas guardadas'}`,
        keywords: 'herramientas biblioteca tools categorias ia mapas mentales alt h',
        shortcut: 'Alt+H',
        run: async () => {
          await openHubModal('tools')
        }
      },
      {
        id: 'action:save-current-tool',
        category: 'action',
        title: 'Guardar página actual en Herramientas',
        subtitle: 'Elige o crea una categoría sin abandonar la página',
        keywords: 'guardar herramienta agregar tool pagina actual',
        run: async () => {
          await openSaveToolModal()
        }
      },
      {
        id: 'action:devtools',
        category: 'action',
        title: 'Inspeccionar página / Abrir consola (DevTools)',
        subtitle: 'Elementos, Consola, Red y Almacenamiento de la pestaña activa',
        keywords: 'inspeccionar consola devtools debug f12 desarrollador',
        shortcut: 'F12',
        run: async () => {
          await toggleActiveTabDevTools(false)
        }
      },
      {
        id: 'action:clear-cache',
        category: 'action',
        title: 'Borrar caché del perfil activo ahora',
        subtitle: 'Libera archivos temporales sin cerrar tus sesiones',
        keywords: 'cache limpiar borrar datos temporales privacidad',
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
        id: 'action:performance',
        category: 'action',
        title: 'Configurar ahorro de memoria y rendimiento',
        subtitle:
          snapshot.memoryStats.autoSuspendMinutes > 0
            ? `Auto-suspensión cada ${snapshot.memoryStats.autoSuspendMinutes} min`
            : 'Auto-suspensión desactivada',
        keywords: 'rendimiento memoria auto suspender configuracion',
        run: async () => {
          await openHubModal('performance')
        }
      },
      {
        id: 'action:extensions',
        category: 'action',
        title: 'Gestionar extensiones de Chrome',
        keywords: 'extensiones bitwarden notion chrome',
        run: async () => {
          await openExtensionsModal()
        }
      },
      {
        id: 'action:downloads',
        category: 'action',
        title: 'Abrir descargas',
        keywords: 'descargas archivos',
        shortcut: 'Ctrl+J',
        run: async () => {
          await openHubModal('downloads')
        }
      },
      {
        id: 'action:theme',
        category: 'action',
        title: snapshot.theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro',
        keywords: 'tema claro oscuro apariencia',
        run: async () => {
          await toggleTheme()
        }
      }
    )

    // 4. Espacios de trabajo
    for (const ws of snapshot.workspaces) {
      if (ws.id === snapshot.activeWorkspace.id) continue
      items.push({
        id: `workspace:${ws.id}`,
        category: 'workspace',
        title: `Cambiar al espacio "${ws.name}"`,
        subtitle: `${ws.tabCount} ${ws.tabCount === 1 ? 'pestaña' : 'pestañas'}`,
        keywords: `espacio workspace ${ws.name}`,
        accentColor: ws.color,
        run: async () => {
          await switchWorkspace(ws.id)
        }
      })
    }

    // 4B. Herramientas guardadas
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

    // 5. Favoritos
    for (const bookmark of snapshot.bookmarks.slice(0, 40)) {
      items.push({
        id: `bookmark:${bookmark.id}`,
        category: 'bookmark',
        title: bookmark.title,
        subtitle: getHost(bookmark.url),
        keywords: `${bookmark.url} ${bookmark.folder} favorito marcador`,
        favicon: bookmark.favicon,
        run: async () => {
          await createTab(bookmark.url)
        }
      })
    }

    // 6. Historial reciente
    const seenUrls = new Set(snapshot.bookmarks.map((b) => b.url))
    for (const entry of historyEntries.slice(0, 40)) {
      if (seenUrls.has(entry.url)) continue
      seenUrls.add(entry.url)
      items.push({
        id: `history:${entry.id}`,
        category: 'history',
        title: entry.title,
        subtitle: getHost(entry.url),
        keywords: `${entry.url} historial`,
        favicon: entry.favicon,
        run: async () => {
          await createTab(entry.url)
        }
      })
    }

    return items
  }, [
    snapshot,
    historyEntries,
    activateTab,
    createTab,
    reopenClosedTab,
    updateGroup,
    switchWorkspace,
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
    const matches = filterPaletteItems(allItems, query, 24)
    const trimmed = query.trim()
    if (trimmed.length > 0) {
      matches.push({
        id: `search:${trimmed}`,
        category: 'action',
        title: `Abrir o buscar "${trimmed}" en nueva pestaña`,
        subtitle: 'Navegar directamente o buscar con tu buscador activo',
        run: async () => {
          await createTab(trimmed)
        }
      })
    }
    return matches
  }, [allItems, query, createTab])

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
    if (item.category === 'tab') {
      if (item.subtitle === 'nexo://newtab') {
        return <Compass className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
      }
      if (item.favicon) {
        return (
          <img
            src={item.favicon}
            alt=""
            className="h-4 w-4 shrink-0 rounded-xs object-contain"
          />
        )
      }
      return <Globe className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.category === 'group') {
      return item.badge === 'Oculta' ? (
        <Eye className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
      ) : (
        <EyeOff className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
      )
    }
    if (item.category === 'workspace') {
      return <Layers className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.category === 'bookmark') {
      return <Bookmark className="h-4 w-4 shrink-0 text-amber-500" />
    }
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
    if (item.category === 'history') {
      return <Clock className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.id === 'action:side-panel') {
      return <PanelRight className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:suspend-inactive' || item.id === 'action:performance') {
      return <Zap className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
    }
    if (item.id === 'action:show-all-groups') {
      return <Eye className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'action:new-tab') {
      return <Plus className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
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
      aria-label="Paleta de comandos rápida"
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
            placeholder="Buscar pestañas, colecciones ocultas, favoritos, historial o acciones..."
            aria-label="Buscar en la paleta de comandos"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[#0f172a] placeholder-[#94a3b8] outline-none dark:text-[#f8fafc] dark:placeholder-[#64748b]"
          />
          <kbd className="shrink-0 rounded-md border border-[#e2e5ec] bg-[#f6f8fc] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#64748b] dark:border-[#2f374a] dark:bg-[#1e2433] dark:text-[#94a3b8]">
            Esc
          </kbd>
        </div>

        {/* Lista de resultados */}
        <div
          ref={listRef}
          role="listbox"
          aria-label="Resultados de comandos"
          className="nexo-scrollbar flex-1 space-y-0.5 overflow-y-auto p-2"
        >
          {filteredItems.map((item, index) => {
            const isSelected = index === selectedIndex
            return (
              <button
                key={item.id}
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

                <span className="flex shrink-0 items-center gap-1.5">
                  {item.shortcut && (
                    <kbd className="rounded border border-[#dce2ee] bg-[#ffffff] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#64748b] dark:border-[#323b50] dark:bg-[#141824] dark:text-[#94a3b8]">
                      {item.shortcut}
                    </kbd>
                  )}
                  <span className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[#94a3b8] dark:text-[#64748b]">
                    {CATEGORY_LABELS[item.category]}
                  </span>
                </span>
              </button>
            )
          })}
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
