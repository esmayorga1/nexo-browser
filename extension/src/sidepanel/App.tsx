import { useEffect, useState, type JSX } from 'react'
import {
  ArrowLeftRight,
  Keyboard,
  LayoutList,
  Moon,
  MoreHorizontal,
  PanelLeft,
  PanelLeftClose,
  Search,
  ShieldCheck,
  Sun,
  Wrench,
  X
} from 'lucide-react'
import { useNexoExtensionStore } from '../store/useNexoExtensionStore'
import { WorkspaceSwitcher } from './components/WorkspaceSwitcher'
import { TabsView } from './components/TabsView'
import { ToolsView } from './components/ToolsView'
import { MemorySaverBar } from './components/MemorySaverBar'
import { CommandPalette } from './components/CommandPalette'
import { MruTabSwitcherModal } from './components/MruTabSwitcherModal'
import { BackupSessionModal } from './components/BackupSessionModal'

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
  const openLeftPanelSettings = useNexoExtensionStore((s) => s.openLeftPanelSettings)
  const openShortcutsSettings = useNexoExtensionStore((s) => s.openShortcutsSettings)
  const feedbackMessage = useNexoExtensionStore((s) => s.feedbackMessage)
  const clearFeedback = useNexoExtensionStore((s) => s.clearFeedback)
  const tabCount = useNexoExtensionStore((s) => s.tabs.length)
  const toolCount = useNexoExtensionStore((s) => s.persisted.tools.items.length)

  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    return initialize()
  }, [initialize])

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
        port.onMessage.addListener((message) => {
          const payload = message as { type?: string } | null
          if (payload?.type === 'NEXO_CLOSE_PANEL') {
            window.close()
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

  // Atajos dentro del panel lateral: Alt+B (ocultar barra), Ctrl+K (paleta) y Alt+Q (selector MRU)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'b'
      ) {
        event.preventDefault()
        window.close()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandPaletteOpen(true)
        return
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'q') {
        event.preventDefault()
        setMruSwitcherOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setCommandPaletteOpen, setMruSwitcherOpen])

  // Auto-ocultar avisos breves tras 3.5 segundos
  useEffect(() => {
    if (!feedbackMessage) return
    const timer = setTimeout(() => clearFeedback(), 3500)
    return () => clearTimeout(timer)
  }, [feedbackMessage, clearFeedback])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f5f6f8] text-[#111827] dark:bg-[#111318] dark:text-[#f3f4f6]">
      {/* Barra superior única, limpia y sin logo duplicado */}
      <header className="relative flex select-none items-center justify-between gap-1 border-b border-[#e2e5ec] bg-white px-2 py-1.5 dark:border-[#242936] dark:bg-[#151923]">
        <button
          type="button"
          onClick={() => window.close()}
          title="Ocultar barra lateral (Alt+B para volver a mostrar)"
          aria-label="Ocultar barra lateral"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>

        <nav
          aria-label="Secciones de Nexo"
          className="inline-flex flex-1 items-center rounded-lg bg-[#f1f4f9] p-0.5 dark:bg-[#10131c]"
        >
          <button
            type="button"
            onClick={() => setActiveSection('tabs')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium transition-all ${
              activeSection === 'tabs'
                ? 'bg-white text-[#1d4ed8] shadow-2xs dark:bg-[#1e2433] dark:text-[#93c5fd]'
                : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" />
            <span>Pestañas</span>
            <span className="text-[10px] opacity-70">{tabCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('tools')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium transition-all ${
              activeSection === 'tools'
                ? 'bg-white text-[#1d4ed8] shadow-2xs dark:bg-[#1e2433] dark:text-[#93c5fd]'
                : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Herramientas</span>
            <span className="text-[10px] opacity-70">{toolCount}</span>
          </button>
        </nav>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="Buscar / Paleta rápida (Ctrl+K)"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setMenuOpen((prev) => !prev)
            }}
            title="Más opciones de Nexo"
            aria-expanded={menuOpen}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>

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
      {feedbackMessage && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium ${
            feedbackMessage.kind === 'error'
              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
              : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
          }`}
        >
          <span className="min-w-0 flex-1 leading-snug">{feedbackMessage.text}</span>
          <button
            type="button"
            onClick={clearFeedback}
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
      ) : activeSection === 'tabs' ? (
        <>
          <WorkspaceSwitcher />
          <TabsView />
        </>
      ) : (
        <ToolsView />
      )}

      {/* Barra inferior compacta de ahorro de memoria */}
      <MemorySaverBar />

      {/* Paleta rápida Ctrl+K */}
      <CommandPalette />

      {/* Selector visual MRU con miniaturas reales */}
      <MruTabSwitcherModal />

      {/* Modal de respaldo completo y recuperación de sesión */}
      <BackupSessionModal />
    </div>
  )
}

export default App
