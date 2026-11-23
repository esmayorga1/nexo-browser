import { useEffect, useState, type JSX } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderOpen,
  Info,
  Loader2,
  Pin,
  PinOff,
  Puzzle,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react'
import { DEFAULT_PROFILE_ACCENT, DEFAULT_PROFILE_NAME } from '@shared/constants'
import type { ChromeDetectedProfile } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

type ModalTab = 'installed' | 'chrome'

interface ExtensionIconBoxProps {
  iconDataUrl: string | null
  name: string
}

function ExtensionIconBox({ iconDataUrl, name }: ExtensionIconBoxProps): JSX.Element {
  const [failed, setFailed] = useState<boolean>(false)

  return (
    <div
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e2e5ec] bg-[#f8f9fb] text-[#2563eb] dark:border-[#2a303d] dark:bg-[#1f2430] dark:text-[#60a5fa]"
    >
      {iconDataUrl && !failed ? (
        <img
          src={iconDataUrl}
          alt={name}
          onError={() => setFailed(true)}
          className="h-6 w-6 rounded object-contain"
        />
      ) : (
        <Puzzle className="h-5 w-5" />
      )}
    </div>
  )
}

export function ExtensionsManagerModal(): JSX.Element | null {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isExtensionsModalOpen = useBrowserStore(
    (state) => state.isExtensionsModalOpen
  )
  const chromeDiscovery = useBrowserStore((state) => state.chromeDiscovery)
  const isDiscoveringChrome = useBrowserStore((state) => state.isDiscoveringChrome)
  const extensionActionError = useBrowserStore(
    (state) => state.extensionActionError
  )
  const closeExtensionsModal = useBrowserStore(
    (state) => state.closeExtensionsModal
  )
  const discoverChromeExtensions = useBrowserStore(
    (state) => state.discoverChromeExtensions
  )
  const importChromeExtension = useBrowserStore(
    (state) => state.importChromeExtension
  )
  const installExtensionFromFolder = useBrowserStore(
    (state) => state.installExtensionFromFolder
  )
  const setExtensionEnabled = useBrowserStore((state) => state.setExtensionEnabled)
  const setExtensionPinned = useBrowserStore((state) => state.setExtensionPinned)
  const removeExtension = useBrowserStore((state) => state.removeExtension)
  const clearExtensionActionError = useBrowserStore(
    (state) => state.clearExtensionActionError
  )

  const [activeTab, setActiveTab] = useState<ModalTab>('installed')
  const [selectedChromeDir, setSelectedChromeDir] = useState<string>('')
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [busyExtensionIds, setBusyExtensionIds] = useState<Record<string, boolean>>({})
  const [isImportingFolder, setIsImportingFolder] = useState<boolean>(false)
  const [batchProgress, setBatchProgress] = useState<{
    current: number
    total: number
  } | null>(null)

  const extensions = snapshot?.extensions ?? []
  const activeProfileName = snapshot?.activeProfile.name ?? DEFAULT_PROFILE_NAME
  const activeProfileAccent =
    snapshot?.activeProfile.accentColor ?? DEFAULT_PROFILE_ACCENT
  const chromeProfiles = chromeDiscovery?.profiles ?? []

  useEffect(() => {
    if (!isExtensionsModalOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void closeExtensionsModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isExtensionsModalOpen, closeExtensionsModal])

  useEffect(() => {
    if (chromeProfiles.length === 0) {
      setSelectedChromeDir('')
      return
    }
    const stillExists = chromeProfiles.some(
      (profile) => profile.directoryName === selectedChromeDir
    )
    if (!stillExists) {
      const preferred =
        chromeProfiles.find((profile) => profile.extensions.length > 0) ??
        chromeProfiles[0]
      setSelectedChromeDir(preferred.directoryName)
    }
  }, [chromeProfiles, selectedChromeDir])

  if (!isExtensionsModalOpen) {
    return null
  }

  const selectedChromeProfile: ChromeDetectedProfile | null =
    chromeProfiles.find((p) => p.directoryName === selectedChromeDir) ??
    chromeProfiles[0] ??
    null

  const availableToImportInProfile =
    selectedChromeProfile?.extensions.filter((ext) => !ext.alreadyInstalled) ?? []

  const totalAvailableInChrome = chromeProfiles.reduce(
    (acc, profile) =>
      acc + profile.extensions.filter((ext) => !ext.alreadyInstalled).length,
    0
  )

  const setBusy = (key: string, value: boolean): void => {
    setBusyExtensionIds((prev) => {
      if (!value) {
        const next = { ...prev }
        delete next[key]
        return next
      }
      return { ...prev, [key]: true }
    })
  }

  const handleInstallFromFolder = async (): Promise<void> => {
    if (isImportingFolder) return
    setIsImportingFolder(true)
    try {
      const result = await installExtensionFromFolder()
      if (result.ok) {
        setActiveTab('installed')
      }
    } finally {
      setIsImportingFolder(false)
    }
  }

  const handleImportSingleChrome = async (
    chromeProfileDir: string,
    chromeExtensionId: string
  ): Promise<void> => {
    const key = `import:${chromeProfileDir}:${chromeExtensionId}`
    if (busyExtensionIds[key] || batchProgress !== null) return
    setBusy(key, true)
    try {
      await importChromeExtension({ chromeProfileDir, chromeExtensionId })
    } finally {
      setBusy(key, false)
    }
  }

  const handleImportAllAvailable = async (): Promise<void> => {
    if (
      !selectedChromeProfile ||
      availableToImportInProfile.length === 0 ||
      batchProgress !== null
    ) {
      return
    }

    const targets = [...availableToImportInProfile]
    setBatchProgress({ current: 0, total: targets.length })
    try {
      for (let i = 0; i < targets.length; i += 1) {
        setBatchProgress({ current: i + 1, total: targets.length })
        await importChromeExtension({
          chromeProfileDir: selectedChromeProfile.directoryName,
          chromeExtensionId: targets[i].chromeExtensionId
        })
      }
    } finally {
      setBatchProgress(null)
    }
  }

  const handleToggleEnabled = async (
    extensionId: string,
    nextEnabled: boolean
  ): Promise<void> => {
    if (busyExtensionIds[extensionId]) return
    setBusy(extensionId, true)
    try {
      await setExtensionEnabled(extensionId, nextEnabled)
    } finally {
      setBusy(extensionId, false)
    }
  }

  const handleTogglePinned = async (
    extensionId: string,
    nextPinned: boolean
  ): Promise<void> => {
    if (busyExtensionIds[extensionId]) return
    setBusy(extensionId, true)
    try {
      await setExtensionPinned(extensionId, nextPinned)
    } finally {
      setBusy(extensionId, false)
    }
  }

  const handleConfirmRemove = async (extensionId: string): Promise<void> => {
    if (busyExtensionIds[extensionId]) return
    setBusy(extensionId, true)
    try {
      const result = await removeExtension(extensionId)
      if (result.ok) {
        setConfirmRemoveId(null)
      }
    } finally {
      setBusy(extensionId, false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="extensions-manager-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          void closeExtensionsModal()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#e2e5ec] bg-[#ffffff] text-[#111827] shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)] dark:border-[#2a303d] dark:bg-[#161922] dark:text-[#f3f4f6] dark:shadow-[0_24px_64px_-20px_rgba(0,0,0,0.7)]">
        {/* Cabecera */}
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-4 border-b border-[#e2e5ec] bg-[#f8f9fb] px-6 py-4 dark:border-[#2a303d] dark:bg-[#111318]">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
            >
              <Puzzle className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="extensions-manager-title"
                  className="text-base font-semibold tracking-tight text-[#111827] dark:text-[#f3f4f6]"
                >
                  Extensiones del perfil
                </h2>
                <span
                  title={`Las extensiones de esta ventana pertenecen al perfil ${activeProfileName}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e5ec] bg-[#ffffff] px-2.5 py-0.5 text-[11px] font-medium text-[#334155] dark:border-[#2a303d] dark:bg-[#1c212d] dark:text-[#cbd5e1]"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: activeProfileAccent }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span>{activeProfileName}</span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#64748b] dark:text-[#94a3b8]">
                Las extensiones se instalan, activan y fijan de forma independiente para cada perfil.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isImportingFolder}
              onClick={() => void handleInstallFromFolder()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-[#334155] transition-colors hover:border-[#cfd6e4] hover:bg-[#f5f6f8] hover:text-[#111827] disabled:opacity-60 dark:border-[#2a303d] dark:bg-[#1e2330] dark:text-[#cbd5e1] dark:hover:border-[#394256] dark:hover:bg-[#252b3b] dark:hover:text-[#f3f4f6]"
            >
              {isImportingFolder ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Cargar carpeta local...</span>
            </button>

            <button
              type="button"
              onClick={() => void closeExtensionsModal()}
              aria-label="Cerrar gestor de extensiones"
              title="Cerrar (Escape)"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navegación por pestañas */}
        <div
          role="tablist"
          aria-label="Secciones de extensiones"
          className="flex shrink-0 items-center gap-1 border-b border-[#e2e5ec] bg-[#ffffff] px-6 pt-2 dark:border-[#2a303d] dark:bg-[#161922]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'installed'}
            onClick={() => setActiveTab('installed')}
            className={[
              'relative inline-flex items-center gap-2 px-3 py-2.5 text-xs font-semibold transition-colors',
              activeTab === 'installed'
                ? 'text-[#2563eb] dark:text-[#60a5fa]'
                : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
            ].join(' ')}
          >
            <span>Instaladas ({extensions.length})</span>
            {activeTab === 'installed' && (
              <span
                aria-hidden="true"
                className="absolute right-1 bottom-0 left-1 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6]"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chrome'}
            onClick={() => setActiveTab('chrome')}
            className={[
              'relative inline-flex items-center gap-2 px-3 py-2.5 text-xs font-semibold transition-colors',
              activeTab === 'chrome'
                ? 'text-[#2563eb] dark:text-[#60a5fa]'
                : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
            ].join(' ')}
          >
            <span>Importar desde Google Chrome</span>
            {isDiscoveringChrome ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : totalAvailableInChrome > 0 ? (
              <span className="rounded-full bg-[#eff4ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#1d4ed8] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]">
                {totalAvailableInChrome}
              </span>
            ) : null}
            {activeTab === 'chrome' && (
              <span
                aria-hidden="true"
                className="absolute right-1 bottom-0 left-1 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6]"
              />
            )}
          </button>
        </div>

        {/* Banner de error */}
        {extensionActionError && (
          <div
            role="alert"
            className="mx-6 mt-4 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-medium">{extensionActionError}</span>
            </div>
            <button
              type="button"
              onClick={clearExtensionActionError}
              aria-label="Cerrar mensaje de error"
              className="rounded p-0.5 text-rose-600 transition-colors hover:bg-rose-200/70 dark:text-rose-300 dark:hover:bg-rose-900/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Contenido desplazable */}
        <div className="nexo-scrollbar min-h-0 flex-1 overflow-y-auto p-6">
          {activeTab === 'installed' ? (
            extensions.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-6 py-12 text-center dark:border-[#2d3444] dark:bg-[#131620]">
                <div
                  aria-hidden="true"
                  className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
                >
                  <Puzzle className="h-6 w-6" />
                </div>
                <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                  No hay extensiones instaladas en «{activeProfileName}»
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-5 text-[#64748b] dark:text-[#94a3b8]">
                  Puedes importar en segundos las extensiones que ya tienes en Google Chrome o cargar cualquier extensión descomprimida desde una carpeta local.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chrome')}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#2563eb] px-4 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Importar desde Google Chrome</span>
                  </button>
                  <button
                    type="button"
                    disabled={isImportingFolder}
                    onClick={() => void handleInstallFromFolder()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-4 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1f2430] dark:text-[#cbd5e1] dark:hover:bg-[#272d3d]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cargar carpeta local...</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {extensions.map((ext) => {
                  const isBusy = Boolean(busyExtensionIds[ext.id])
                  const isConfirming = confirmRemoveId === ext.id
                  const sourceLabel =
                    ext.source === 'chrome-import'
                      ? 'Importada de Chrome'
                      : 'Carpeta local'

                  return (
                    <article
                      key={ext.id}
                      className={[
                        'rounded-xl border p-4 transition-colors',
                        ext.enabled
                          ? 'border-[#e2e5ec] bg-[#ffffff] dark:border-[#2a303d] dark:bg-[#1b202b]'
                          : 'border-[#e2e5ec]/80 bg-[#f8f9fb]/80 opacity-85 dark:border-[#252b38] dark:bg-[#141822]'
                      ].join(' ')}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <ExtensionIconBox
                            iconDataUrl={ext.iconDataUrl}
                            name={ext.name}
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="truncate text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                                {ext.name}
                              </h3>
                              <span className="rounded-md bg-[#f1f4f9] px-1.5 py-0.5 text-[11px] font-medium text-[#64748b] dark:bg-[#252b3b] dark:text-[#94a3b8]">
                                v{ext.version}
                              </span>
                              <span className="rounded-md border border-[#e2e5ec] bg-[#f8f9fb] px-1.5 py-0.5 text-[10px] font-medium text-[#475569] dark:border-[#2f3646] dark:bg-[#161a24] dark:text-[#cbd5e1]">
                                {sourceLabel}
                              </span>
                              <span className="rounded-md bg-[#eff4ff] px-1.5 py-0.5 text-[10px] font-medium text-[#1d4ed8] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]">
                                MV{ext.manifestVersion}
                              </span>
                            </div>

                            {ext.description && (
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#64748b] dark:text-[#94a3b8]">
                                {ext.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Controles de la extensión */}
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePinned(ext.id, !ext.isPinned)}
                            aria-pressed={ext.isPinned}
                            aria-label={
                              ext.isPinned
                                ? `Desfijar ${ext.name} de la barra superior`
                                : `Fijar ${ext.name} en la barra superior`
                            }
                            title={
                              ext.isPinned
                                ? 'Desfijar de la barra superior'
                                : 'Fijar en la barra superior'
                            }
                            className={[
                              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:opacity-55',
                              ext.isPinned
                                ? 'border-[#2563eb]/40 bg-[#eff4ff] text-[#1d4ed8] hover:bg-[#e2ecff] dark:border-[#3b82f6]/45 dark:bg-[#2563eb]/20 dark:text-[#93c5fd] dark:hover:bg-[#2563eb]/30'
                                : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#94a3b8] dark:hover:bg-[#2a3140] dark:hover:text-[#f3f4f6]'
                            ].join(' ')}
                          >
                            {ext.isPinned ? (
                              <>
                                <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Fijada</span>
                              </>
                            ) : (
                              <>
                                <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Fijar</span>
                              </>
                            )}
                          </button>

                          {/* Interruptor Activar / Desactivar */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={ext.enabled}
                            aria-label={
                              ext.enabled
                                ? `Desactivar ${ext.name}`
                                : `Activar ${ext.name}`
                            }
                            disabled={isBusy}
                            onClick={() => void handleToggleEnabled(ext.id, !ext.enabled)}
                            title={ext.enabled ? 'Desactivar extensión' : 'Activar extensión'}
                            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-2.5 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] disabled:opacity-55 dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]"
                          >
                            <span
                              aria-hidden="true"
                              className={[
                                'relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors',
                                ext.enabled
                                  ? 'bg-[#2563eb] dark:bg-[#3b82f6]'
                                  : 'bg-[#cbd5e1] dark:bg-[#475569]'
                              ].join(' ')}
                            >
                              <span
                                className={[
                                  'inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform',
                                  ext.enabled ? 'translate-x-3.5' : 'translate-x-0.5'
                                ].join(' ')}
                              />
                            </span>
                            <span>{ext.enabled ? 'Activa' : 'Inactiva'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmRemoveId(isConfirming ? null : ext.id)
                            }
                            aria-label={`Eliminar extensión ${ext.name}`}
                            title="Eliminar extensión del perfil"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-55 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* Error de carga si existe */}
                      {ext.loadError && (
                        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-200">
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            <strong>Error al cargar:</strong> {ext.loadError}
                          </span>
                        </div>
                      )}

                      {/* Avisos de compatibilidad */}
                      {ext.compatibilityWarnings.length > 0 && (
                        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/30 dark:text-amber-200">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                            aria-hidden="true"
                          />
                          <div className="space-y-0.5">
                            {ext.compatibilityWarnings.map((warning, index) => (
                              <p key={index}>{warning}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Confirmación inline de eliminación */}
                      {isConfirming && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-500/35 dark:bg-rose-950/35">
                          <span className="text-xs font-medium text-rose-700 dark:text-rose-200">
                            ¿Eliminar «{ext.name}» del perfil {activeProfileName}?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConfirmRemove(ext.id)}
                              className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
                            >
                              Eliminar
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRemoveId(null)}
                              className="rounded-md border border-[#e2e5ec] bg-[#ffffff] px-2.5 py-1 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )
          ) : (
            /* Pestaña 2: Importar desde Google Chrome */
            <div className="space-y-4">
              {/* Aviso informativo en modo solo lectura + botón reescanear */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dbe6fb] bg-[#f4f8ff] px-4 py-3 dark:border-[#253654] dark:bg-[#151e30]">
                <div className="flex min-w-0 flex-1 items-start gap-2.5 text-xs text-[#1e3a8a] dark:text-[#bfdbfe]">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]"
                    aria-hidden="true"
                  />
                  <p className="leading-5">
                    Nexo detecta automáticamente los perfiles y extensiones de Google Chrome instalados en este equipo Windows en modo solo lectura.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isDiscoveringChrome || batchProgress !== null}
                  onClick={() => void discoverChromeExtensions()}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#c7d9fa] bg-[#ffffff] px-3 text-xs font-medium text-[#1d4ed8] transition-colors hover:bg-[#eff4ff] disabled:opacity-60 dark:border-[#2d436a] dark:bg-[#1a253b] dark:text-[#93c5fd] dark:hover:bg-[#22304d]"
                >
                  <RefreshCw
                    className={[
                      'h-3.5 w-3.5',
                      isDiscoveringChrome ? 'animate-spin' : ''
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <span>Volver a escanear</span>
                </button>
              </div>

              {isDiscoveringChrome && !chromeDiscovery ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-[#64748b] dark:text-[#94a3b8]">
                  <Loader2
                    className="h-6 w-6 animate-spin text-[#2563eb] dark:text-[#3b82f6]"
                    aria-hidden="true"
                  />
                  <span>Buscando perfiles y extensiones de Google Chrome...</span>
                </div>
              ) : !chromeDiscovery?.found || chromeProfiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-6 py-10 text-center dark:border-[#2d3444] dark:bg-[#131620]">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                    No se detectaron perfiles con extensiones en Google Chrome
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs leading-5 text-[#64748b] dark:text-[#94a3b8]">
                    {chromeDiscovery?.error ||
                      'No se encontró una instalación local de Google Chrome con extensiones disponibles. También puedes cargar cualquier extensión desde una carpeta local.'}
                  </p>
                  <button
                    type="button"
                    disabled={isImportingFolder}
                    onClick={() => void handleInstallFromFolder()}
                    className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#2563eb] px-4 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cargar carpeta local...</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Selector de perfil de Google Chrome detectado */}
                  <div className="space-y-2">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                      Perfiles de Google Chrome detectados ({chromeProfiles.length})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {chromeProfiles.map((profile) => {
                        const isSelected =
                          selectedChromeProfile?.directoryName ===
                          profile.directoryName
                        return (
                          <button
                            key={profile.directoryName}
                            type="button"
                            onClick={() =>
                              setSelectedChromeDir(profile.directoryName)
                            }
                            aria-pressed={isSelected}
                            className={[
                              'flex flex-col items-start rounded-xl border px-3.5 py-2 text-left transition-all',
                              isSelected
                                ? 'border-[#2563eb] bg-[#eff4ff] dark:border-[#3b82f6] dark:bg-[#1d2b47]'
                                : 'border-[#e2e5ec] bg-[#ffffff] hover:border-[#cfd6e4] hover:bg-[#f8f9fb] dark:border-[#2a303d] dark:bg-[#1b202b] dark:hover:border-[#384154]'
                            ].join(' ')}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={[
                                  'text-xs font-semibold',
                                  isSelected
                                    ? 'text-[#1d4ed8] dark:text-[#93c5fd]'
                                    : 'text-[#111827] dark:text-[#f3f4f6]'
                                ].join(' ')}
                              >
                                {profile.displayName}
                              </span>
                              <span className="rounded-full bg-[#e8eefb] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155] dark:bg-[#273147] dark:text-[#cbd5e1]">
                                {profile.extensions.length}
                              </span>
                            </div>
                            {profile.accountEmail && (
                              <span className="mt-0.5 max-w-[200px] truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                                {profile.accountEmail}
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Lista de extensiones del perfil de Chrome seleccionado */}
                  {selectedChromeProfile && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e5ec] pt-4 dark:border-[#2a303d]">
                        <div>
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                            Extensiones en «{selectedChromeProfile.displayName}»
                          </h3>
                          <p className="mt-0.5 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                            {selectedChromeProfile.extensions.length === 0
                              ? 'Este perfil de Chrome no tiene extensiones de usuario.'
                              : `${selectedChromeProfile.extensions.length} detectadas · ${availableToImportInProfile.length} disponibles para importar`}
                          </p>
                        </div>

                        {availableToImportInProfile.length > 0 && (
                          <button
                            type="button"
                            disabled={batchProgress !== null}
                            onClick={() => void handleImportAllAvailable()}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                          >
                            {batchProgress !== null ? (
                              <>
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                                <span>
                                  Importando ({batchProgress.current}/
                                  {batchProgress.total})...
                                </span>
                              </>
                            ) : (
                              <>
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Importar todas las disponibles</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {selectedChromeProfile.extensions.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-4 py-8 text-center text-xs text-[#64748b] dark:border-[#2d3444] dark:bg-[#131620] dark:text-[#94a3b8]">
                          No se encontraron extensiones instaladas en este perfil de Google Chrome.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {selectedChromeProfile.extensions.map((ext) => {
                            const importKey = `import:${selectedChromeProfile.directoryName}:${ext.chromeExtensionId}`
                            const isImportingThis = Boolean(busyExtensionIds[importKey])

                            return (
                              <article
                                key={ext.chromeExtensionId}
                                className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-3.5 dark:border-[#2a303d] dark:bg-[#1b202b]"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex min-w-0 flex-1 items-start gap-3">
                                    <ExtensionIconBox
                                      iconDataUrl={ext.iconDataUrl}
                                      name={ext.name}
                                    />

                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <h4 className="truncate text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                                          {ext.name}
                                        </h4>
                                        <span className="rounded-md bg-[#f1f4f9] px-1.5 py-0.5 text-[11px] font-medium text-[#64748b] dark:bg-[#252b3b] dark:text-[#94a3b8]">
                                          v{ext.version}
                                        </span>
                                        <span className="rounded-md bg-[#eff4ff] px-1.5 py-0.5 text-[10px] font-medium text-[#1d4ed8] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]">
                                          MV{ext.manifestVersion}
                                        </span>
                                      </div>

                                      {ext.description && (
                                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#64748b] dark:text-[#94a3b8]">
                                          {ext.description}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="shrink-0">
                                    {ext.alreadyInstalled ? (
                                      <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/35 dark:text-emerald-300">
                                        <CheckCircle2
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                        <span>Ya instalada</span>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={
                                          isImportingThis || batchProgress !== null
                                        }
                                        onClick={() =>
                                          void handleImportSingleChrome(
                                            selectedChromeProfile.directoryName,
                                            ext.chromeExtensionId
                                          )
                                        }
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                                      >
                                        {isImportingThis ? (
                                          <>
                                            <Loader2
                                              className="h-3.5 w-3.5 animate-spin"
                                              aria-hidden="true"
                                            />
                                            <span>Importando...</span>
                                          </>
                                        ) : (
                                          <>
                                            <Download
                                              className="h-3.5 w-3.5"
                                              aria-hidden="true"
                                            />
                                            <span>Importar</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {ext.compatibilityWarnings.length > 0 && (
                                  <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/30 dark:text-amber-200">
                                    <AlertTriangle
                                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                                      aria-hidden="true"
                                    />
                                    <div className="space-y-0.5">
                                      {ext.compatibilityWarnings.map(
                                        (warning, index) => (
                                          <p key={index}>{warning}</p>
                                        )
                                      )}
                                    </div>
                                  </div>
                                )}
                              </article>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
