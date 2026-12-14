import { useEffect, useState, type JSX } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  FolderPlus,
  Keyboard,
  Moon,
  MoreHorizontal,
  PanelLeft,
  PanelLeftClose,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Users,
  Wrench,
  X
} from 'lucide-react'
import { useNexoExtensionStore } from '../store/useNexoExtensionStore'
import { useProfileManagerStore } from '../store/useProfileManagerStore'
import type { ProfileManagerRuntimeState } from '../services/profileManagerProtocol'
import { WorkspaceSwitcher } from './components/WorkspaceSwitcher'
import { FavoritesGrid } from './components/FavoritesGrid'
import { TabsView } from './components/TabsView'
import { ToolsView } from './components/ToolsView'
import { MemorySaverBar } from './components/MemorySaverBar'
import { CommandPalette } from './components/CommandPalette'
import { MruTabSwitcherModal } from './components/MruTabSwitcherModal'
import { BackupSessionModal } from './components/BackupSessionModal'
import { ProfileSelectorBar } from './components/ProfileSelectorBar'
import { ProfileSettingsModal } from './components/ProfileSettingsModal'

export function App(): JSX.Element {
  const initialize = useNexoExtensionStore((s) => s.initialize)
  const isReady = useNexoExtensionStore((s) => s.isReady)
  const theme = useNexoExtensionStore((s) => s.persisted.settings.theme)
  const activeSection = useNexoExtensionStore((s) => s.activeSection)
  const setActiveSection = useNexoExtensionStore((s) => s.setActiveSection)
  const toggleTheme = useNexoExtensionStore((s) => s.toggleTheme)
  const setCommandPaletteOpen = useNexoExtensionStore((s) => s.setCommandPaletteOpen)
  const setMruSwitcherOpen = useNexoExtensionStore((s) => s.setMruSwitcherOpen)
  const setBackupModalOpen = useNexoExtensionStore((s) => s.setBackupModalOpen)
  const setCreateCollectionOpen = useNexoExtensionStore((s) => s.setCreateCollectionOpen)
  const newTab = useNexoExtensionStore((s) => s.newTab)
  const closeTab = useNexoExtensionStore((s) => s.closeTab)
  const tabs = useNexoExtensionStore((s) => s.tabs)
  const openLeftPanelSettings = useNexoExtensionStore((s) => s.openLeftPanelSettings)
  const openShortcutsSettings = useNexoExtensionStore((s) => s.openShortcutsSettings)
  const feedbackMessage = useNexoExtensionStore((s) => s.feedbackMessage)
  const clearFeedback = useNexoExtensionStore((s) => s.clearFeedback)
  const toolCount = useNexoExtensionStore((s) => s.persisted.tools.items.length)
  const initializeProfileManager = useProfileManagerStore((s) => s.initialize)
  const setProfileSettingsOpen = useProfileManagerStore((s) => s.setSettingsOpen)
  const restoreAllProfileWindows = useProfileManagerStore((s) => s.restoreAllWindows)
  const pmFeedback = useProfileManagerStore((s) => s.feedback)
  const clearPmFeedback = useProfileManagerStore((s) => s.clearFeedback)

  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    return initialize()
  }, [initialize])

  useEffect(() => {
    return initializeProfileManager()
  }, [initializeProfileManager])

  // Mantener canal ligero con el Service Worker para poder ocultar/mostrar el panel en 1 clic o atajo
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.connect || !chrome.windows?.getCurrent) {
      return
    }
    let activePort: chrome.runtime.Port | null = null
    let cancelled = false

    const connectPanelPort = async (): Promise<void> => {
      try {
        const currentWin = await chrome.windows.getCurrent()
        if (cancelled || typeof currentWin.id !== 'number') return
        const port = chrome.runtime.connect({ name: `nexo-sidepanel:${currentWin.id}` })
        activePort = port
        port.onDisconnect.addListener(() => {
          // Consumir chrome.runtime.lastError para evitar "Unchecked runtime.lastError" en sidepanel.html:0
          void chrome.runtime?.lastError
          if (activePort === port) {
            activePort = null
          }
        })
        port.onMessage.addListener((message) => {
          const payload = message as { type?: string; state?: ProfileManagerRuntimeState } | null
          if (payload?.type === 'NEXO_CLOSE_PANEL') {
            window.close()
          } else if (payload?.type === 'NEXO_PM_STATE' && payload.state) {
            useProfileManagerStore.getState().applyRuntimeState(payload.state)
          }
        })
      } catch {
        // Ignorar si el contexto se cerró antes de conectar
      }
    }

    void connectPanelPort()

    return () => {
      cancelled = true
      try {
        activePort?.disconnect()
      } catch {
        // Ignorar desconexión duplicada
      }
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const close = (): void => setMenuOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpen])

  // Atajos dentro del panel lateral: Alt+B (ocultar), Alt+H (Herramientas), Alt+G (nueva colección), Alt+T (nueva pestaña), Ctrl+K (paleta) y Alt+Q (MRU)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const key = event.key.toLowerCase()
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        if (key === 'b') {
          event.preventDefault()
          window.close()
          return
        }
        if (key === 'h') {
          event.preventDefault()
          setActiveSection(activeSection === 'tools' ? 'tabs' : 'tools')
          return
        }
        if (key === 'g') {
          event.preventDefault()
          setActiveSection('tabs')
          setCreateCollectionOpen(true)
          return
        }
        if (key === 't') {
          event.preventDefault()
          void newTab()
          return
        }
        if (key === 'p') {
          event.preventDefault()
          setProfileSettingsOpen(true)
          return
        }
      }
      if ((event.ctrlKey || event.metaKey) && key === 'k') {
        event.preventDefault()
        setCommandPaletteOpen(true)
        return
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && key === 'w') {
        event.preventDefault()
        const active = tabs.find((t) => t.active)
        if (active) {
          void closeTab(active.id)
        }
        return
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && key === 'q') {
        event.preventDefault()
        setMruSwitcherOpen(true)
        return
      }
      if (
        key === 'escape' &&
        activeSection === 'tools' &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault()
        setActiveSection('tabs')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeSection,
    setActiveSection,
    setCommandPaletteOpen,
    setCreateCollectionOpen,
    setMruSwitcherOpen,
    newTab,
    closeTab,
    tabs,
    setProfileSettingsOpen
  ])

  // Auto-ocultar avisos breves tras 3.5 segundos
  useEffect(() => {
    if (!feedbackMessage) return
    const timer = setTimeout(() => clearFeedback(), 3500)
    return () => clearTimeout(timer)
  }, [feedbackMessage, clearFeedback])

  useEffect(() => {
    if (!pmFeedback) return
    const timer = setTimeout(() => clearPmFeedback(), 4000)
    return () => clearTimeout(timer)
  }, [pmFeedback, clearPmFeedback])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f5f6f8] text-[#111827] dark:bg-[#111318] dark:text-[#f3f4f6]">
      {/* Barra superior ultra-minimalista orientada a comandos */}
      <header className="relative flex select-none items-center justify-between gap-1.5 border-b border-[#e2e5ec] bg-white px-2 py-1.5 dark:border-[#242936] dark:bg-[#151923]">
        {activeSection === 'tools' ? (
          <>
            <button
              type="button"
              onClick={() => setActiveSection('tabs')}
              title="Volver a Pestañas (Esc o Alt+H)"
              className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#334155] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#cbd5e1] dark:hover:bg-[#222838] dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Pestañas</span>
            </button>

            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f172a] dark:text-[#f8fafc]">
              <Wrench className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
              <span>Herramientas</span>
              <span className="text-[10.5px] font-normal text-[#64748b] dark:text-[#94a3b8]">
                ({toolCount})
              </span>
            </span>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => window.close()}
              title="Ocultar barra lateral (Alt+B para volver a mostrar)"
              aria-label="Ocultar barra lateral"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Abrir herramientas y comandos rápidos (Ctrl+K)"
              className="inline-flex h-7 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg bg-[#f1f4f9] px-2.5 text-[11.5px] text-[#64748b] transition-colors hover:bg-[#e6ebf3] hover:text-[#334155] dark:bg-[#10131c] dark:text-[#94a3b8] dark:hover:bg-[#1c2231] dark:hover:text-[#e2e8f0]"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Search className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="truncate">Herramientas o comandos...</span>
              </span>
              <kbd className="shrink-0 rounded bg-white/80 px-1 py-0.5 text-[9.5px] font-medium text-[#64748b] shadow-2xs dark:bg-white/10 dark:text-[#94a3b8]">
                Ctrl+K
              </kbd>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setMenuOpen((prev) => !prev)
          }}
          title="Más opciones de Nexo"
          aria-expanded={menuOpen}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>

        {/* Menú desplegable limpio */}
        {menuOpen && (
          <div
            role="menu"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-full right-2 z-50 mt-1 w-56 overflow-hidden rounded-xl border border-[#d6dbe5] bg-white py-1 text-xs shadow-xl dark:border-[#2e3545] dark:bg-[#191e29]"
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                window.close()
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <span className="inline-flex items-center gap-2">
                <PanelLeftClose className="h-3.5 w-3.5 text-[#64748b]" />
                <span>Ocultar barra lateral</span>
              </span>
              <kbd className="rounded bg-black/5 px-1 text-[10px] text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                Alt+B
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setActiveSection(activeSection === 'tools' ? 'tabs' : 'tools')
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <span className="inline-flex items-center gap-2">
                <Wrench className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
                <span>
                  {activeSection === 'tools' ? 'Volver a Pestañas' : `Herramientas (${toolCount})`}
                </span>
              </span>
              <kbd className="rounded bg-black/5 px-1 text-[10px] text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                Alt+H
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setActiveSection('tabs')
                setCreateCollectionOpen(true)
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <span className="inline-flex items-center gap-2">
                <FolderPlus className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
                <span>Nueva colección</span>
              </span>
              <kbd className="rounded bg-black/5 px-1 text-[10px] text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                Alt+G
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setMruSwitcherOpen(true)
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <span className="inline-flex items-center gap-2">
                <ArrowLeftRight className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
                <span>Selector visual MRU</span>
              </span>
              <kbd className="rounded bg-black/5 px-1 text-[10px] text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                Alt+Shift+Q
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setBackupModalOpen(true)
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Respaldo y sesión (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setProfileSettingsOpen(true)
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <span className="inline-flex items-center gap-2">
                <Users className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
                <span>Gestor de perfiles</span>
              </span>
              <kbd className="rounded bg-black/5 px-1 text-[10px] text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                Alt+P
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                void restoreAllProfileWindows()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>Restaurar ventanas de perfiles</span>
            </button>

            <div className="my-1 border-t border-[#e2e5ec] dark:border-[#2a303d]" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                void toggleTheme()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-indigo-500" />
              )}
              <span>{theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                void openLeftPanelSettings()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <PanelLeft className="h-3.5 w-3.5 text-[#64748b]" />
              <span>Posición del panel (Chrome)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                void openShortcutsSettings()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
            >
              <Keyboard className="h-3.5 w-3.5 text-[#64748b]" />
              <span>Atajos de teclado</span>
            </button>
          </div>
        )}
      </header>

      {/* Aviso breve de estado / error */}
      {(feedbackMessage || pmFeedback) && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium ${
            (feedbackMessage ?? pmFeedback)!.kind === 'error'
              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
              : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
          }`}
        >
          <span className="min-w-0 flex-1 leading-snug">
            {(feedbackMessage ?? pmFeedback)!.text}
          </span>
          <button
            type="button"
            onClick={() => {
              if (feedbackMessage) clearFeedback()
              else clearPmFeedback()
            }}
            className="rounded p-0.5 hover:bg-black/10"
            aria-label="Cerrar aviso"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Contenido principal */}
      {!isReady ? (
        <div className="flex flex-1 items-center justify-center text-xs text-[#64748b] dark:text-[#94a3b8]">
          Cargando...
        </div>
      ) : (
        <>
          {/* Cuadrícula 3×3 de Favoritos del espacio activo (siempre fija arriba) */}
          <FavoritesGrid />

          {activeSection === 'tabs' ? <TabsView /> : <ToolsView />}

          {/* Selector compacto de perfiles de Chrome */}
          <ProfileSelectorBar />

          {/* Barra inferior compacta de Espacios / flujos de trabajo (estilo Arc) */}
          <WorkspaceSwitcher />
        </>
      )}

      {/* Barra inferior compacta de ahorro de memoria */}
      <MemorySaverBar />

      {/* Paleta rápida Ctrl+K */}
      <CommandPalette />

      {/* Selector visual MRU con miniaturas reales */}
      <MruTabSwitcherModal />

      {/* Modal de respaldo completo y recuperación de sesión */}
      <BackupSessionModal />

      {/* Modal de configuración del Gestor unificado de perfiles */}
      <ProfileSettingsModal />
    </div>
  )
}

export default App
