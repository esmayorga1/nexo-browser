import type { JSX } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Command,
  Download,
  Moon,
  PanelLeft,
  PanelRight,
  RotateCw,
  Sun,
  Wrench,
  X
} from 'lucide-react'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import { AddressBar } from '@renderer/components/AddressBar'
import { ExtensionsToolbar } from '@renderer/components/ExtensionsToolbar'

export function TopBar(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isHubModalOpen = useBrowserStore((state) => state.isHubModalOpen)
  const hubActiveTab = useBrowserStore((state) => state.hubActiveTab)
  const toggleSidebar = useBrowserStore((state) => state.toggleSidebar)
  const goBack = useBrowserStore((state) => state.goBack)
  const goForward = useBrowserStore((state) => state.goForward)
  const reloadOrStop = useBrowserStore((state) => state.reloadOrStop)
  const toggleTheme = useBrowserStore((state) => state.toggleTheme)
  const openHubModal = useBrowserStore((state) => state.openHubModal)
  const openCommandPalette = useBrowserStore((state) => state.openCommandPalette)
  const toggleSidePanel = useBrowserStore((state) => state.toggleSidePanel)
  const isCommandPaletteOpen = useBrowserStore((state) => state.isCommandPaletteOpen)

  const activeTab =
    snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null
  const isSidebarOpen = snapshot?.isSidebarOpen ?? true
  const isSidePanelOpen = snapshot?.sidePanel.isOpen ?? false
  const theme = snapshot?.theme ?? 'light'
  const canGoBack = activeTab?.canGoBack ?? false
  const canGoForward = activeTab?.canGoForward ?? false
  const isLoading = activeTab?.isLoading ?? false
  const canReload = Boolean(activeTab && !activeTab.isInternal)
  const hasActiveDownload = Boolean(
    snapshot?.downloads.some((download) => download.state === 'progressing')
  )

  const iconButtonBase =
    'flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:focus-visible:ring-[#3b82f6]'

  const enabledButton =
    'text-[#475569] hover:bg-[#e8ebf1] hover:text-[#111827] active:bg-[#dde2eb] dark:text-[#94a3b8] dark:hover:bg-[#1f2430] dark:hover:text-[#f3f4f6] dark:active:bg-[#272d3b]'

  const disabledButton = 'cursor-not-allowed text-[#94a3b8]/55 dark:text-[#64748b]/45'

  return (
    <header
      className="app-drag nexo-chrome flex h-12 shrink-0 items-center gap-2 border-b border-[#e2e5ec] bg-[#f5f6f8] pr-[142px] pl-2.5 dark:border-[#2a303d] dark:bg-[#111318]"
      aria-label="Barra superior de navegación"
    >
      <div className="app-no-drag flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => void toggleSidebar()}
          aria-label={isSidebarOpen ? 'Ocultar barra lateral' : 'Mostrar barra lateral'}
          aria-pressed={isSidebarOpen}
          title={isSidebarOpen ? 'Ocultar barra lateral (Ctrl+B)' : 'Mostrar barra lateral (Ctrl+B)'}
          className={[
            iconButtonBase,
            isSidebarOpen
              ? 'bg-[#e8ebf1]/80 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
              : enabledButton
          ].join(' ')}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div
          aria-hidden="true"
          className="mx-1 h-4 w-px bg-[#e2e5ec] dark:bg-[#2a303d]"
        />

        <button
          type="button"
          disabled={!canGoBack}
          onClick={() => void goBack()}
          aria-label="Ir atrás"
          title="Atrás"
          className={[iconButtonBase, canGoBack ? enabledButton : disabledButton].join(' ')}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          disabled={!canGoForward}
          onClick={() => void goForward()}
          aria-label="Ir adelante"
          title="Adelante"
          className={[iconButtonBase, canGoForward ? enabledButton : disabledButton].join(' ')}
        >
          <ArrowRight className="h-4 w-4" />
        </button>

        <button
          type="button"
          disabled={!canReload && !isLoading}
          onClick={() => void reloadOrStop()}
          aria-label={isLoading ? 'Detener carga' : 'Recargar página'}
          title={isLoading ? 'Detener carga' : 'Recargar página'}
          className={[
            iconButtonBase,
            canReload || isLoading ? enabledButton : disabledButton
          ].join(' ')}
        >
          {isLoading ? <X className="h-4 w-4" /> : <RotateCw className="h-4 w-4" />}
        </button>
      </div>

      <div className="app-no-drag mx-auto flex min-w-0 flex-1 max-w-3xl items-center">
        <AddressBar />
      </div>

      <div className="app-no-drag flex shrink-0 items-center gap-0.5">
        <ExtensionsToolbar />

        <div
          aria-hidden="true"
          className="mx-1 h-4 w-px bg-[#e2e5ec] dark:bg-[#2a303d]"
        />

        <button
          type="button"
          onClick={() => void openCommandPalette()}
          aria-label="Abrir paleta de comandos rápida"
          aria-pressed={isCommandPaletteOpen}
          title="Paleta de comandos rápida (Ctrl+K)"
          className={[
            iconButtonBase,
            isCommandPaletteOpen
              ? 'bg-[#e8ebf1]/90 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
              : enabledButton
          ].join(' ')}
        >
          <Command className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void toggleSidePanel()}
          aria-label={isSidePanelOpen ? 'Cerrar panel lateral de IA' : 'Abrir panel lateral de IA'}
          aria-pressed={isSidePanelOpen}
          title={
            isSidePanelOpen
              ? 'Cerrar panel lateral (Ctrl+Shift+A)'
              : 'Panel lateral de IA / productividad (Ctrl+Shift+A)'
          }
          className={[
            iconButtonBase,
            isSidePanelOpen
              ? 'bg-[#e8ebf1]/90 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
              : enabledButton
          ].join(' ')}
        >
          <PanelRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void openHubModal('tools')}
          aria-label="Abrir biblioteca de herramientas"
          aria-pressed={isHubModalOpen && hubActiveTab === 'tools'}
          title="Herramientas"
          className={[
            iconButtonBase,
            isHubModalOpen && hubActiveTab === 'tools'
              ? 'bg-[#e8ebf1]/90 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
              : enabledButton
          ].join(' ')}
        >
          <Wrench className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void openHubModal('downloads')}
          aria-label="Abrir descargas"
          aria-pressed={isHubModalOpen && hubActiveTab === 'downloads'}
          title={
            hasActiveDownload
              ? 'Descargas en curso (Ctrl+J)'
              : 'Descargas (Ctrl+J)'
          }
          className={[
            'relative',
            iconButtonBase,
            isHubModalOpen && hubActiveTab === 'downloads'
              ? 'bg-[#e8ebf1]/90 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
              : enabledButton
          ].join(' ')}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {hasActiveDownload && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 h-2 w-2 animate-pulse rounded-full bg-[#2563eb] ring-1 ring-[#f5f6f8] dark:bg-[#3b82f6] dark:ring-[#111318]"
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => void openHubModal('history')}
          aria-label="Historial, favoritos y permisos"
          aria-pressed={
            isHubModalOpen && hubActiveTab !== 'downloads' && hubActiveTab !== 'tools'
          }
          title="Historial, favoritos y permisos (Ctrl+H)"
          className={[
            iconButtonBase,
            isHubModalOpen && hubActiveTab !== 'downloads' && hubActiveTab !== 'tools'
              ? 'bg-[#e8ebf1]/90 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
              : enabledButton
          ].join(' ')}
        >
          <BookMarked className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void toggleTheme()}
          aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          className={[iconButtonBase, enabledButton].join(' ')}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  )
}
