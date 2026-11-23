import type { JSX } from 'react'
import { Plus } from 'lucide-react'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import { WorkspaceIcon } from '@renderer/components/WorkspaceIcon'

export function WorkspaceBar(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const switchWorkspace = useBrowserStore((state) => state.switchWorkspace)
  const openWorkspaceModal = useBrowserStore((state) => state.openWorkspaceModal)

  const workspaces = snapshot?.workspaces ?? []
  const activeWorkspaceId = snapshot?.activeWorkspace.id ?? null

  return (
    <div
      aria-label="Espacios de trabajo"
      className="flex items-center gap-1"
    >
      <div
        role="tablist"
        aria-label="Seleccionar espacio de trabajo"
        className="nexo-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5"
      >
        {workspaces.map((workspace) => {
          const isActive = workspace.id === activeWorkspaceId
          const tabLabel =
            workspace.tabCount === 1
              ? '1 pestaña'
              : `${workspace.tabCount} pestañas`

          return (
            <button
              key={workspace.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (!isActive) {
                  void switchWorkspace(workspace.id)
                }
              }}
              title={`${workspace.name} (${tabLabel})`}
              className={[
                'flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:focus-visible:ring-[#3b82f6]',
                isActive
                  ? 'border-[#d6dce8] bg-[#ffffff] text-[#111827] shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:border-[#343c4d] dark:bg-[#222733] dark:text-[#f3f4f6] dark:shadow-none'
                  : 'border-transparent bg-transparent text-[#64748b] hover:bg-[#edf0f5] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#1e2330] dark:hover:text-[#f3f4f6]'
              ].join(' ')}
            >
              <WorkspaceIcon
                icon={workspace.icon}
                style={{ color: workspace.color }}
                className="h-3 w-3 shrink-0"
              />
              <span className="max-w-[92px] truncate">{workspace.name}</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => void openWorkspaceModal()}
        aria-label="Gestionar espacios de trabajo"
        title="Crear o gestionar espacios de trabajo"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-[#64748b] transition-colors hover:border-[#e2e5ec] hover:bg-[#ffffff] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:text-[#94a3b8] dark:hover:border-[#2a303d] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6] dark:focus-visible:ring-[#3b82f6]"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
