import { useState, type JSX, type MouseEvent } from 'react'
import { Puzzle } from 'lucide-react'
import type { InstalledExtensionState } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

interface ExtensionToolbarButtonProps {
  extension: InstalledExtensionState
  onOpenPopup: (
    extensionId: string,
    event: MouseEvent<HTMLButtonElement>
  ) => void
}

function ExtensionToolbarButton({
  extension,
  onOpenPopup
}: ExtensionToolbarButtonProps): JSX.Element {
  const [iconFailed, setIconFailed] = useState<boolean>(false)

  const tooltip = extension.loadError
    ? `${extension.name} v${extension.version} — Error al cargar`
    : extension.popupPath
      ? `${extension.name} v${extension.version}`
      : `${extension.name} v${extension.version} (sin ventana emergente)`

  return (
    <button
      type="button"
      onClick={(event) => onOpenPopup(extension.id, event)}
      aria-label={`Abrir extensión ${extension.name}`}
      title={tooltip}
      className="relative flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] transition-colors duration-150 hover:bg-[#e8ebf1] hover:text-[#111827] active:bg-[#dde2eb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:text-[#94a3b8] dark:hover:bg-[#1f2430] dark:hover:text-[#f3f4f6] dark:active:bg-[#272d3b] dark:focus-visible:ring-[#3b82f6]"
    >
      {extension.iconDataUrl && !iconFailed ? (
        <img
          src={extension.iconDataUrl}
          alt=""
          onError={() => setIconFailed(true)}
          className="h-4 w-4 rounded-[3px] object-contain"
        />
      ) : (
        <Puzzle className="h-4 w-4" aria-hidden="true" />
      )}

      {extension.loadError && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-rose-500 ring-1 ring-[#f5f6f8] dark:ring-[#111318]"
        />
      )}
    </button>
  )
}

export function ExtensionsToolbar(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isExtensionsModalOpen = useBrowserStore(
    (state) => state.isExtensionsModalOpen
  )
  const openExtensionPopup = useBrowserStore((state) => state.openExtensionPopup)
  const openExtensionsModal = useBrowserStore(
    (state) => state.openExtensionsModal
  )

  const extensions = snapshot?.extensions ?? []
  const pinnedExtensions = extensions.filter((ext) => ext.enabled && ext.isPinned)
  const enabledCount = extensions.filter((ext) => ext.enabled).length

  const handleOpenPopup = (
    extensionId: string,
    event: MouseEvent<HTMLButtonElement>
  ): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    void openExtensionPopup(extensionId, {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    })
  }

  const puzzleTooltip =
    enabledCount === 0
      ? 'Extensiones del perfil'
      : enabledCount === 1
        ? 'Extensiones del perfil (1 activa)'
        : `Extensiones del perfil (${enabledCount} activas)`

  return (
    <div
      aria-label="Barra de extensiones"
      className="flex shrink-0 items-center gap-0.5"
    >
      {pinnedExtensions.length > 0 && (
        <>
          <div className="flex items-center gap-0.5">
            {pinnedExtensions.map((extension) => (
              <ExtensionToolbarButton
                key={extension.id}
                extension={extension}
                onOpenPopup={handleOpenPopup}
              />
            ))}
          </div>

          <div
            aria-hidden="true"
            className="mx-1 h-4 w-px bg-[#e2e5ec] dark:bg-[#2a303d]"
          />
        </>
      )}

      <button
        type="button"
        onClick={() => void openExtensionsModal()}
        aria-label="Extensiones del perfil"
        aria-pressed={isExtensionsModalOpen}
        title={puzzleTooltip}
        className={[
          'relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:focus-visible:ring-[#3b82f6]',
          isExtensionsModalOpen
            ? 'bg-[#e8ebf1]/90 text-[#2563eb] hover:bg-[#dfe4ed] dark:bg-[#1f2430] dark:text-[#3b82f6] dark:hover:bg-[#272d3b]'
            : 'text-[#475569] hover:bg-[#e8ebf1] hover:text-[#111827] active:bg-[#dde2eb] dark:text-[#94a3b8] dark:hover:bg-[#1f2430] dark:hover:text-[#f3f4f6] dark:active:bg-[#272d3b]'
        ].join(' ')}
      >
        <Puzzle className="h-4 w-4" aria-hidden="true" />
        {enabledCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#2563eb] ring-1 ring-[#f5f6f8] dark:bg-[#3b82f6] dark:ring-[#111318]"
          />
        )}
      </button>
    </div>
  )
}
