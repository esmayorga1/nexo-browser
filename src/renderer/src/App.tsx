import { useEffect, useRef, type JSX } from 'react'
import { INTERNAL_NEWTAB_URL, SIDEBAR_DEFAULT_WIDTH } from '@shared/constants'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import { useViewportSync } from '@renderer/hooks/useViewportSync'
import { TopBar } from '@renderer/components/TopBar'
import { Sidebar } from '@renderer/components/Sidebar'
import { NewTabPage } from '@renderer/components/NewTabPage'
import { ErrorBanner } from '@renderer/components/ErrorBanner'
import { ProfileManagerModal } from '@renderer/components/ProfileManagerModal'
import { WorkspaceManagerModal } from '@renderer/components/WorkspaceManagerModal'
import { ExtensionsManagerModal } from '@renderer/components/ExtensionsManagerModal'
import { PermissionPromptBar } from '@renderer/components/PermissionPromptBar'
import { BrowserHubModal } from '@renderer/components/BrowserHubModal'
import { TabSwitcherOverlay } from '@renderer/components/TabSwitcherOverlay'
import { CommandPaletteModal } from '@renderer/components/CommandPaletteModal'
import { SaveToolModal } from '@renderer/components/SaveToolModal'
import { SidePanelHost } from '@renderer/components/SidePanelHost'

export function App(): JSX.Element {
  const initialize = useBrowserStore((state) => state.initialize)
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isReady = useBrowserStore((state) => state.isReady)
  const isProfileModalOpen = useBrowserStore((state) => state.isProfileModalOpen)
  const isWorkspaceModalOpen = useBrowserStore((state) => state.isWorkspaceModalOpen)
  const isExtensionsModalOpen = useBrowserStore(
    (state) => state.isExtensionsModalOpen
  )
  const isHubModalOpen = useBrowserStore((state) => state.isHubModalOpen)
  const isCommandPaletteOpen = useBrowserStore((state) => state.isCommandPaletteOpen)
  const isSaveToolModalOpen = useBrowserStore((state) => state.isSaveToolModalOpen)
  const reloadOrStop = useBrowserStore((state) => state.reloadOrStop)
  const navigateTab = useBrowserStore((state) => state.navigateTab)

  const viewportRef = useRef<HTMLDivElement | null>(null)

  const isSidebarOpen = snapshot?.isSidebarOpen ?? true
  const sidebarWidth = snapshot?.sidebarWidth ?? SIDEBAR_DEFAULT_WIDTH

  useEffect(() => {
    return initialize()
  }, [initialize])

  useViewportSync(viewportRef, isSidebarOpen, sidebarWidth)

  const activeTab =
    snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f5f6f8] text-[#111827] dark:bg-[#111318] dark:text-[#f3f4f6]">
      <TopBar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <PermissionPromptBar />

          <div
            ref={viewportRef}
            aria-label="Área de contenido web"
            className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#ffffff] dark:bg-[#111318]"
          >
            {!isReady ? (
              <div className="flex h-full w-full items-center justify-center text-sm text-[#64748b] dark:text-[#94a3b8]">
                Iniciando Nexo...
              </div>
            ) : activeTab?.loadError ? (
              <ErrorBanner
                error={activeTab.loadError}
                onRetry={() => void reloadOrStop()}
                onGoHome={() => void navigateTab(INTERNAL_NEWTAB_URL, activeTab.id)}
              />
            ) : !activeTab || activeTab.isInternal ? (
              <NewTabPage />
            ) : null}
          </div>
        </div>

        <SidePanelHost />
      </div>

      {isProfileModalOpen && <ProfileManagerModal />}
      {isWorkspaceModalOpen && <WorkspaceManagerModal />}
      {isExtensionsModalOpen && <ExtensionsManagerModal />}
      {isHubModalOpen && <BrowserHubModal />}
      {isCommandPaletteOpen && <CommandPaletteModal />}
      {isSaveToolModalOpen && <SaveToolModal />}
      <TabSwitcherOverlay />
    </div>
  )
}

export default App
