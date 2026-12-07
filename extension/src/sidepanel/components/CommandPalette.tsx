import { useEffect, useMemo, useState, type JSX, type KeyboardEvent } from 'react'
import { Eye, FolderPlus, Globe, Layers, Moon, Plus, Search, Sun, Wrench, X, Zap } from 'lucide-react'
import { filterPaletteItems, type PaletteSearchItem } from '@shared/commandPaletteSearch'
import { isAllowedRemoteUrl } from '@shared/url'
import { CHROME_GROUP_COLOR_HEX } from '../../types/extension'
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

  const activateTab = useNexoExtensionStore((s) => s.activateTab)
  const restoreHiddenCollection = useNexoExtensionStore((s) => s.restoreHiddenCollection)
  const switchWorkspace = useNexoExtensionStore((s) => s.switchWorkspace)
  const newTab = useNexoExtensionStore((s) => s.newTab)
  const discardAllInactiveTabs = useNexoExtensionStore((s) => s.discardAllInactiveTabs)
  const toggleTheme = useNexoExtensionStore((s) => s.toggleTheme)
  const setActiveSection = useNexoExtensionStore((s) => s.setActiveSection)
  const addTool = useNexoExtensionStore((s) => s.addTool)
  const openLeftPanelSettings = useNexoExtensionStore((s) => s.openLeftPanelSettings)
  const quickSwitchPreviousTab = useNexoExtensionStore((s) => s.quickSwitchPreviousTab)
  const setMruSwitcherOpen = useNexoExtensionStore((s) => s.setMruSwitcherOpen)
  const setBackupModalOpen = useNexoExtensionStore((s) => s.setBackupModalOpen)
  const setCreateCollectionOpen = useNexoExtensionStore((s) => s.setCreateCollectionOpen)
  const saveCurrentSessionBackupNow = useNexoExtensionStore((s) => s.saveCurrentSessionBackupNow)
  const restoreLastSessionBackup = useNexoExtensionStore((s) => s.restoreLastSessionBackup)
  const openShortcutsSettings = useNexoExtensionStore((s) => s.openShortcutsSettings)
  const pmSnapshot = useProfileManagerStore((s) => s.snapshot)
  const switchToProfile = useProfileManagerStore((s) => s.switchToProfile)
  const setProfileSettingsOpen = useProfileManagerStore((s) => s.setSettingsOpen)
  const restoreAllProfileWindows = useProfileManagerStore((s) => s.restoreAllWindows)
  const showAllWindowsTemporarily = useProfileManagerStore((s) => s.showAllWindowsTemporarily)
  const setWindowMode = useProfileManagerStore((s) => s.setWindowMode)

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

    // Pestañas abiertas
    for (const tab of tabs) {
      items.push({
        id: `tab:${tab.id}`,
        category: 'tab',
        title: tab.title,
        subtitle: tab.url,
        keywords: `pestana tab ${tab.discarded ? 'suspendida' : ''}`,
        badge: tab.active ? 'Activa' : tab.discarded ? 'Suspendida' : 'Pestaña',
        favicon: tab.favicon,
        run: () => activateTab(tab.id)
      })
    }

    // Colecciones ocultas
    for (const col of persisted.hiddenCollections) {
      items.push({
        id: `col:${col.id}`,
        category: 'group',
        title: col.name,
        subtitle: `${col.tabs.length} pestaña(s) ocultas — restaurar colección`,
        keywords: `coleccion oculta grupo ${col.tabs.map((t) => t.title).join(' ')}`,
        badge: 'Oculta',
        accentColor: CHROME_GROUP_COLOR_HEX[col.color],
        run: () => restoreHiddenCollection(col.id)
      })
    }

    // Espacios de trabajo
    for (const ws of persisted.workspaces) {
      items.push({
        id: `ws:${ws.id}`,
        category: 'workspace',
        title: ws.name,
        subtitle:
          ws.id === persisted.activeWorkspaceId
            ? 'Espacio de trabajo actual'
            : `Cambiar a este espacio (${ws.savedTabs.length} pestañas guardadas)`,
        keywords: 'espacio workspace cambiar',
        badge: ws.id === persisted.activeWorkspaceId ? 'Actual' : 'Espacio',
        accentColor: ws.color,
        run: () => switchWorkspace(ws.id)
      })
    }

    // Biblioteca de Herramientas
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

    // Acciones rápidas
    items.push({
      id: 'act:new-tab',
      category: 'action',
      title: 'Abrir nueva pestaña',
      subtitle: 'Crea una pestaña en la ventana actual (también Ctrl+T)',
      keywords: 'nueva pestana crear tab ctrl t',
      badge: 'Ctrl+T',
      run: () => newTab()
    })

    items.push({
      id: 'act:new-collection',
      category: 'action',
      title: 'Crear nueva colección',
      subtitle: 'Agrupa la pestaña actual en una colección con nombre y color',
      keywords: 'nueva coleccion crear grupo carpeta alt g',
      badge: 'Alt+G',
      run: () => {
        setActiveSection('tabs')
        setCreateCollectionOpen(true)
      }
    })

    if (activeTab && isAllowedRemoteUrl(activeTab.url)) {
      items.push({
        id: 'act:save-tool',
        category: 'action',
        title: 'Guardar pestaña actual en Herramientas',
        subtitle: activeTab.title,
        keywords: 'guardar herramienta favorito biblioteca',
        badge: 'Acción',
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
      id: 'act:discard-inactive',
      category: 'action',
      title: 'Suspender pestañas inactivas (ahorrar RAM)',
      subtitle: 'Libera memoria descartando pestañas en segundo plano',
      keywords: 'memoria ram dormir suspender ahorro',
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
      subtitle: 'Alterna la apariencia del panel lateral Nexo',
      keywords: 'tema oscuro claro apariencia dark light',
      badge: 'Tema',
      run: () => toggleTheme()
    })

    items.push({
      id: 'act:open-tools',
      category: 'action',
      title: 'Abrir Biblioteca de Herramientas',
      subtitle: 'Ver tus herramientas guardadas, categorías y exportar/importar JSON',
      keywords: 'herramientas biblioteca json tools alt h',
      badge: 'Alt+H',
      run: () => setActiveSection('tools')
    })

    items.push({
      id: 'act:open-tabs',
      category: 'action',
      title: 'Volver a vista de Pestañas',
      subtitle: 'Regresa a tus pestañas, colecciones y Favoritos 3×3',
      keywords: 'pestanas volver tabs lista',
      badge: 'Esc',
      run: () => setActiveSection('tabs')
    })

    items.push({
      id: 'act:mru-quick',
      category: 'action',
      title: 'Alternar a la última pestaña usada (MRU · Alt+Q)',
      subtitle: 'Salto instantáneo tipo Ctrl+Tab a la pestaña anterior',
      keywords: 'mru ctrl tab alt tab anterior reciente cambiar pestana',
      badge: 'Alt+Q',
      run: () => quickSwitchPreviousTab()
    })

    items.push({
      id: 'act:mru-switcher',
      category: 'action',
      title: 'Abrir selector visual de pestañas recientes (MRU)',
      subtitle: 'Lista ordenada por uso reciente navegable con Tab / flechas',
      keywords: 'selector visual mru ctrl tab alt tab recientes',
      badge: 'Alt+Shift+Q',
      run: () => setMruSwitcherOpen(true)
    })

    items.push({
      id: 'act:open-backup',
      category: 'action',
      title: 'Abrir Respaldo completo y recuperación de sesión',
      subtitle: 'Exportar/importar todo en JSON y gestionar auto-guardado',
      keywords: 'respaldo backup exportar importar json guardar sesion',
      badge: 'Respaldo',
      run: () => setBackupModalOpen(true)
    })

    items.push({
      id: 'act:save-session-now',
      category: 'action',
      title: 'Guardar respaldo de sesión actual ahora',
      subtitle: 'Guarda pestañas fijadas, abiertas y colecciones del espacio activo',
      keywords: 'guardar sesion snapshot respaldo pestanas',
      badge: 'Sesión',
      run: async () => {
        await saveCurrentSessionBackupNow()
      }
    })

    if (persisted.lastSessionBackup) {
      items.push({
        id: 'act:restore-session',
        category: 'action',
        title: `Restaurar última sesión guardada («${persisted.lastSessionBackup.workspaceName}»)`,
        subtitle: 'Reabre pestañas fijadas, abiertas y colecciones respaldadas',
        keywords: 'restaurar recuperar sesion anterior pestanas',
        badge: 'Recuperar',
        run: async () => {
          await restoreLastSessionBackup()
        }
      })
    }

    // Perfiles de Chrome registrados en el Gestor unificado
    for (const profile of pmSnapshot?.profiles ?? []) {
      if (profile.status === 'disconnected') continue
      items.push({
        id: `profile:${profile.installationId}`,
        category: 'workspace',
        title: `Perfil: ${profile.name}`,
        subtitle:
          profile.status === 'active'
            ? `Perfil activo (${profile.tabCount} pestañas)`
            : `Cambiar manualmente a este perfil (${profile.tabCount} pestañas)`,
        keywords: `perfil profile chrome ventana cambiar ${profile.name}`,
        badge: profile.status === 'active' ? 'Activo' : 'Perfil',
        accentColor: profile.color,
        run: async () => {
          await switchToProfile(profile.installationId)
        }
      })
    }

    items.push({
      id: 'act:profile-settings',
      category: 'action',
      title: 'Configurar Gestor unificado de perfiles',
      subtitle: 'Registrar perfiles, modos de ventanas, colores, orden y estado del host nativo',
      keywords: 'perfiles profile gestor configurar nativo host alt p',
      badge: 'Alt+P',
      run: () => setProfileSettingsOpen(true)
    })

    items.push({
      id: 'act:profile-restore-all',
      category: 'action',
      title: 'Restaurar todas las ventanas de perfiles (Recuperación)',
      subtitle: 'Vuelve visibles todas las ventanas administradas de Chrome',
      keywords: 'restaurar recuperar ventanas perfiles ocultas',
      badge: 'Recuperar',
      run: async () => {
        await restoreAllProfileWindows()
      }
    })

    items.push({
      id: 'act:profile-show-all-temp',
      category: 'action',
      title: 'Mostrar temporalmente todas las ventanas de perfiles',
      subtitle: 'Muestra todos los perfiles sin abandonar el modo unificado',
      keywords: 'mostrar todas ventanas perfiles temporalmente',
      badge: 'Perfiles',
      run: async () => {
        await showAllWindowsTemporarily()
      }
    })

    items.push({
      id: 'act:profile-toggle-mode',
      category: 'action',
      title:
        pmSnapshot?.mode === 'unified'
          ? 'Cambiar perfiles a Modo tradicional (múltiples ventanas)'
          : 'Cambiar perfiles a Modo unificado (1 ventana visible)',
      subtitle: 'Alterna entre ocultar perfiles inactivos o mantener múltiples ventanas',
      keywords: 'modo unificado tradicional ventanas perfiles',
      badge: 'Modo',
      run: async () => {
        await setWindowMode(pmSnapshot?.mode === 'unified' ? 'traditional' : 'unified')
      }
    })

    items.push({
      id: 'act:shortcuts',
      category: 'action',
      title: 'Personalizar atajos de teclado de Nexo en Chrome',
      subtitle: 'Abre chrome://extensions/shortcuts para ajustar Alt+Q y Ctrl+Shift+K',
      keywords: 'atajos teclado shortcuts configurar ctrl tab',
      badge: 'Ajustes',
      run: () => openShortcutsSettings()
    })

    items.push({
      id: 'act:move-panel-left',
      category: 'action',
      title: 'Mover panel lateral a la izquierda (Ajustes de Chrome)',
      subtitle: 'Abre Apariencia → Panel lateral → Mostrar a la izquierda',
      keywords: 'izquierda panel lateral mover posicion apariencia chrome',
      badge: 'Ajustes',
      run: () => openLeftPanelSettings()
    })

    return items
  }, [
    tabs,
    persisted,
    activateTab,
    restoreHiddenCollection,
    switchWorkspace,
    newTab,
    addTool,
    discardAllInactiveTabs,
    toggleTheme,
    setActiveSection,
    openLeftPanelSettings,
    quickSwitchPreviousTab,
    setMruSwitcherOpen,
    setBackupModalOpen,
    setCreateCollectionOpen,
    saveCurrentSessionBackupNow,
    restoreLastSessionBackup,
    openShortcutsSettings,
    pmSnapshot,
    switchToProfile,
    setProfileSettingsOpen,
    restoreAllProfileWindows,
    showAllWindowsTemporarily,
    setWindowMode
  ])

  const filtered = useMemo(() => filterPaletteItems(allItems, query, 25), [allItems, query])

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
    if (item.category === 'workspace') {
      return <Layers className="h-4 w-4 shrink-0" style={{ color: item.accentColor }} />
    }
    if (item.category === 'group') {
      return <Eye className="h-4 w-4 shrink-0" style={{ color: item.accentColor }} />
    }
    if (item.category === 'tool') {
      return <Wrench className="h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
    }
    if (item.id === 'act:new-tab') return <Plus className="h-4 w-4 shrink-0 text-[#2563eb]" />
    if (item.id === 'act:new-collection') {
      return <FolderPlus className="h-4 w-4 shrink-0 text-[#2563eb]" />
    }
    if (item.id === 'act:discard-inactive') {
      return <Moon className="h-4 w-4 shrink-0 text-emerald-600" />
    }
    if (item.id === 'act:toggle-theme') {
      return persisted.settings.theme === 'dark' ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-500" />
      ) : (
        <Moon className="h-4 w-4 shrink-0 text-indigo-500" />
      )
    }
    if (item.category === 'action') return <Zap className="h-4 w-4 shrink-0 text-amber-500" />
    return <Globe className="h-4 w-4 shrink-0 text-[#64748b]" />
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paleta rápida de Nexo"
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
            placeholder="Buscar pestañas, colecciones, espacios, herramientas o acciones..."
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
              Sin resultados para «{query}».
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIndex
              return (
                <button
                  key={item.id}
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
