import { useEffect, useMemo, useState, type JSX, type KeyboardEvent } from 'react'
import {
  ArrowLeftRight,
  FolderPlus,
  Moon,
  PanelLeftClose,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Users,
  Wrench,
  X,
  Zap
} from 'lucide-react'
import { filterPaletteItems, type PaletteSearchItem } from '@shared/commandPaletteSearch'
import { isAllowedRemoteUrl } from '@shared/url'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'
import { useProfileManagerStore } from '../../store/useProfileManagerStore'

interface ExecutablePaletteItem extends PaletteSearchItem {
  run: () => void | Promise<void>
}

export function CommandPalette(): JSX.Element | null {
  const isOpen = useNexoExtensionStore((s) => s.isCommandPaletteOpen)
  const setOpen = useNexoExtensionStore((s) => s.setCommandPaletteOpen)
  const tabs = useNexoExtensionStore((s) => s.tabs)
  const persisted = useNexoExtensionStore((s) => s.persisted)

  const newTab = useNexoExtensionStore((s) => s.newTab)
  const discardAllInactiveTabs = useNexoExtensionStore((s) => s.discardAllInactiveTabs)
  const toggleTheme = useNexoExtensionStore((s) => s.toggleTheme)
  const setActiveSection = useNexoExtensionStore((s) => s.setActiveSection)
  const addTool = useNexoExtensionStore((s) => s.addTool)
  const quickSwitchPreviousTab = useNexoExtensionStore((s) => s.quickSwitchPreviousTab)
  const setMruSwitcherOpen = useNexoExtensionStore((s) => s.setMruSwitcherOpen)
  const setBackupModalOpen = useNexoExtensionStore((s) => s.setBackupModalOpen)
  const setCreateCollectionOpen = useNexoExtensionStore((s) => s.setCreateCollectionOpen)
  const setProfileSettingsOpen = useProfileManagerStore((s) => s.setSettingsOpen)
  const restoreAllProfileWindows = useProfileManagerStore((s) => s.restoreAllWindows)

  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)

  useEffect(() => {
    if (isOpen) {
      setQuery('')
      setSelectedIndex(0)
    }
  }, [isOpen])

  const allItems = useMemo<ExecutablePaletteItem[]>(() => {
    const items: ExecutablePaletteItem[] = []
    const activeTab = tabs.find((t) => t.active) ?? null

    // 1. Únicamente Herramientas guardadas
    const catNameById = new Map(persisted.tools.categories.map((c) => [c.id, c.name]))
    for (const tool of persisted.tools.items) {
      items.push({
        id: `tool:${tool.id}`,
        category: 'tool',
        title: tool.name,
        subtitle: tool.description || tool.url,
        keywords: `herramienta tool ${catNameById.get(tool.categoryId) ?? ''} ${tool.url}`,
        badge: catNameById.get(tool.categoryId) ?? 'Herramienta',
        favicon: tool.favicon,
        run: () => newTab(tool.url)
      })
    }

    // 2. Comandos esenciales y guía rápida de cómo usarlos
    items.push({
      id: 'act:open-tools',
      category: 'action',
      title: 'Abrir Biblioteca de Herramientas',
      subtitle: 'Usa Alt+H para ver, ordenar o gestionar todas tus herramientas',
      keywords: 'herramientas biblioteca json tools alt h comando',
      badge: 'Alt+H',
      run: () => setActiveSection('tools')
    })

    if (activeTab && isAllowedRemoteUrl(activeTab.url)) {
      items.push({
        id: 'act:save-tool',
        category: 'action',
        title: 'Guardar página actual en Herramientas',
        subtitle: `Añade «${activeTab.title}» a tu biblioteca de herramientas`,
        keywords: 'guardar herramienta agregar biblioteca pagina actual',
        badge: 'Herramienta',
        run: async () => {
          const firstCatId = persisted.tools.categories[0]?.id ?? 'cat-productividad'
          await addTool({
            name: activeTab.title || activeTab.url,
            url: activeTab.url,
            categoryId: firstCatId,
            favicon: activeTab.favicon
          })
          setActiveSection('tools')
        }
      })
    }

    items.push({
      id: 'act:new-tab',
      category: 'action',
      title: 'Nueva pestaña',
      subtitle: 'Usa Alt+T en el panel o Ctrl+T en Chrome para abrir una pestaña nueva',
      keywords: 'nueva pestana crear tab alt t ctrl t comando',
      badge: 'Alt+T',
      run: () => newTab()
    })

    items.push({
      id: 'act:new-collection',
      category: 'action',
      title: 'Nueva colección',
      subtitle: 'Usa Alt+G para agrupar la pestaña actual con nombre y color',
      keywords: 'nueva coleccion crear grupo carpeta alt g comando',
      badge: 'Alt+G',
      run: () => {
        setActiveSection('tabs')
        setCreateCollectionOpen(true)
      }
    })

    items.push({
      id: 'act:toggle-panel',
      category: 'action',
      title: 'Ocultar o mostrar barra lateral Nexo',
      subtitle: 'Usa Alt+B en cualquier momento para plegar o volver a abrir Nexo',
      keywords: 'ocultar mostrar barra lateral panel alt b comando',
      badge: 'Alt+B',
      run: () => {
        window.close()
      }
    })

    items.push({
      id: 'act:mru-quick',
      category: 'action',
      title: 'Alternar a la última pestaña usada (MRU)',
      subtitle: 'Usa Alt+Q para saltar al instante a la pestaña anterior',
      keywords: 'mru ctrl tab alt q anterior reciente cambiar comando',
      badge: 'Alt+Q',
      run: () => quickSwitchPreviousTab()
    })

    items.push({
      id: 'act:mru-switcher',
      category: 'action',
      title: 'Selector visual de pestañas recientes',
      subtitle: 'Usa Alt+Shift+Q para navegar tus pestañas recientes con flechas',
      keywords: 'selector visual mru alt shift q recientes comando',
      badge: 'Alt+Shift+Q',
      run: () => setMruSwitcherOpen(true)
    })

    items.push({
      id: 'act:profile-settings',
      category: 'action',
      title: 'Gestor unificado de perfiles',
      subtitle: 'Usa Alt+P para registrar perfiles, cambiar modo o revisar el host nativo',
      keywords: 'perfiles profile gestor configurar alt p comando',
      badge: 'Alt+P',
      run: () => setProfileSettingsOpen(true)
    })

    items.push({
      id: 'act:profile-restore-all',
      category: 'action',
      title: 'Restaurar todas las ventanas de perfiles',
      subtitle: 'Vuelve visibles de inmediato todas las ventanas administradas de Chrome',
      keywords: 'restaurar recuperar ventanas perfiles ocultas comando',
      badge: 'Recuperar',
      run: async () => {
        await restoreAllProfileWindows()
      }
    })

    items.push({
      id: 'act:open-backup',
      category: 'action',
      title: 'Respaldo y sesión (.json)',
      subtitle: 'Exporta o importa tus espacios, favoritos, herramientas y sesión',
      keywords: 'respaldo backup exportar importar json sesion comando',
      badge: 'Respaldo',
      run: () => setBackupModalOpen(true)
    })

    items.push({
      id: 'act:discard-inactive',
      category: 'action',
      title: 'Suspender pestañas inactivas',
      subtitle: 'Libera memoria RAM descartando pestañas que no estás usando',
      keywords: 'memoria ram dormir suspender ahorro comando',
      badge: 'Memoria',
      run: async () => {
        await discardAllInactiveTabs()
      }
    })

    items.push({
      id: 'act:toggle-theme',
      category: 'action',
      title:
        persisted.settings.theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro',
      subtitle: 'Alterna entre modo claro y modo oscuro en el panel lateral',
      keywords: 'tema oscuro claro apariencia dark light comando',
      badge: 'Tema',
      run: () => toggleTheme()
    })

    return items
  }, [
    tabs,
    persisted,
    newTab,
    addTool,
    discardAllInactiveTabs,
    toggleTheme,
    setActiveSection,
    quickSwitchPreviousTab,
    setMruSwitcherOpen,
    setBackupModalOpen,
    setCreateCollectionOpen,
    setProfileSettingsOpen,
    restoreAllProfileWindows
  ])

  const filtered = useMemo(() => filterPaletteItems(allItems, query, 30), [allItems, query])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  if (!isOpen) return null

  const executeItem = (item: ExecutablePaletteItem | undefined): void => {
    if (!item) return
    setOpen(false)
    void item.run()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      )
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      executeItem(filtered[selectedIndex])
    }
  }

  const renderIcon = (item: ExecutablePaletteItem): JSX.Element => {
    if (item.favicon) {
      return <img src={item.favicon} alt="" className="h-4 w-4 shrink-0 rounded-sm object-contain" />
    }
    if (item.category === 'tool' || item.id === 'act:open-tools' || item.id === 'act:save-tool') {
      return <Wrench className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'act:new-tab') return <Plus className="h-4 w-4 shrink-0 text-[#2563eb]" />
    if (item.id === 'act:new-collection') {
      return <FolderPlus className="h-4 w-4 shrink-0 text-[#2563eb]" />
    }
    if (item.id === 'act:toggle-panel') {
      return <PanelLeftClose className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
    }
    if (item.id === 'act:mru-quick' || item.id === 'act:mru-switcher') {
      return <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'act:profile-settings') {
      return <Users className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'act:profile-restore-all') {
      return <RotateCcw className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
    }
    if (item.id === 'act:open-backup') {
      return <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
    }
    if (item.id === 'act:discard-inactive') {
      return <Moon className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
    }
    if (item.id === 'act:toggle-theme') {
      return persisted.settings.theme === 'dark' ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-500" />
      ) : (
        <Moon className="h-4 w-4 shrink-0 text-indigo-500" />
      )
    }
    return <Zap className="h-4 w-4 shrink-0 text-amber-500" />
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de herramientas y comandos"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-2.5 pt-8 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full flex-col overflow-hidden rounded-2xl border border-[#d6dbe5] bg-white shadow-2xl dark:border-[#2e3545] dark:bg-[#161a24]"
      >
        <div className="flex items-center gap-2 border-b border-[#e2e5ec] px-3 py-2.5 dark:border-[#242936]">
          <Search className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
            placeholder="Buscar herramientas o comandos..."
            className="min-w-0 flex-1 bg-transparent text-xs text-[#111827] outline-none placeholder:text-[#94a3b8] dark:text-[#f3f4f6]"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[#64748b] hover:bg-black/5 dark:text-[#94a3b8]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="nexo-scrollbar flex-1 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[#64748b] dark:text-[#94a3b8]">
              Sin herramientas ni comandos para «{query}».
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIndex
              const prevCategory = idx > 0 ? filtered[idx - 1].category : null
              const showSectionHeader = idx === 0 || prevCategory !== item.category
              const sectionTitle = item.category === 'tool' ? 'Herramientas' : 'Comandos y atajos'

              return (
                <div key={item.id}>
                  {showSectionHeader && (
                    <div
                      className={`px-2.5 pb-1 text-[10px] font-semibold tracking-wide text-[#64748b] uppercase dark:text-[#94a3b8] ${
                        idx === 0 ? 'pt-1' : 'mt-2 border-t border-[#e2e5ec]/70 pt-2 dark:border-[#242936]'
                      }`}
                    >
                      {sectionTitle}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#2563eb]/12 text-[#111827] dark:bg-[#3b82f6]/20 dark:text-[#f8fafc]'
                        : 'text-[#334155] hover:bg-[#f1f5f9] dark:text-[#cbd5e1] dark:hover:bg-[#1e2433]'
                    }`}
                  >
                    {renderIcon(item)}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{item.title}</div>
                      {item.subtitle && (
                        <div className="truncate text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                    {item.badge && (
                      <span className="shrink-0 rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-medium text-[#475569] dark:bg-white/10 dark:text-[#cbd5e1]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                </div>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#e2e5ec] px-3 py-1.5 text-[10px] text-[#64748b] dark:border-[#242936] dark:text-[#94a3b8]">
          <span>↑↓ navegar · Enter ejecutar</span>
          <span>Esc cerrar</span>
        </div>
      </div>
    </div>
  )
}
