import { useEffect, useState, type FormEvent, type JSX } from 'react'
import { Check, Layers, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  DEFAULT_PROFILE_NAME,
  DEFAULT_WORKSPACE_COLOR,
  DEFAULT_WORKSPACE_ICON,
  GROUP_COLORS,
  MAX_WORKSPACES_PER_PROFILE,
  WORKSPACE_ICONS
} from '@shared/constants'
import type { WorkspaceIconId, WorkspaceSummary } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import { WorkspaceIcon } from '@renderer/components/WorkspaceIcon'

const COLOR_LABELS: Record<string, string> = {
  '#2563eb': 'Azul cobalto',
  '#059669': 'Verde esmeralda',
  '#7c3aed': 'Violeta',
  '#d97706': 'Ámbar',
  '#dc2626': 'Rojo carmesí',
  '#0891b2': 'Cian',
  '#db2777': 'Fucsia',
  '#64748b': 'Gris pizarra'
}

const ICON_LABELS: Record<WorkspaceIconId, string> = {
  layers: 'Capas',
  briefcase: 'Trabajo',
  code: 'Código',
  book: 'Lectura',
  compass: 'Explorar',
  sparkles: 'Ideas',
  home: 'Inicio',
  rocket: 'Proyectos'
}

export function WorkspaceManagerModal(): JSX.Element | null {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isWorkspaceModalOpen = useBrowserStore((state) => state.isWorkspaceModalOpen)
  const workspaceActionError = useBrowserStore((state) => state.workspaceActionError)
  const closeWorkspaceModal = useBrowserStore((state) => state.closeWorkspaceModal)
  const switchWorkspace = useBrowserStore((state) => state.switchWorkspace)
  const createWorkspace = useBrowserStore((state) => state.createWorkspace)
  const updateWorkspace = useBrowserStore((state) => state.updateWorkspace)
  const deleteWorkspace = useBrowserStore((state) => state.deleteWorkspace)
  const clearWorkspaceActionError = useBrowserStore(
    (state) => state.clearWorkspaceActionError
  )

  const workspaces = snapshot?.workspaces ?? []
  const activeWorkspaceId = snapshot?.activeWorkspace.id ?? null
  const activeProfileName = snapshot?.activeProfile.name ?? DEFAULT_PROFILE_NAME

  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState<string>('')
  const [color, setColor] = useState<string>(DEFAULT_WORKSPACE_COLOR)
  const [icon, setIcon] = useState<WorkspaceIconId>(DEFAULT_WORKSPACE_ICON)
  const [switchOnCreate, setSwitchOnCreate] = useState<boolean>(true)
  const [localError, setLocalError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)

  useEffect(() => {
    if (!isWorkspaceModalOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void closeWorkspaceModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isWorkspaceModalOpen, closeWorkspaceModal])

  if (!isWorkspaceModalOpen) {
    return null
  }

  const editingWorkspace =
    editingWorkspaceId !== null
      ? workspaces.find((workspace) => workspace.id === editingWorkspaceId) ?? null
      : null

  const canCreateMore = workspaces.length < MAX_WORKSPACES_PER_PROFILE
  const canDeleteWorkspaces = workspaces.length > 1
  const displayedError = localError ?? workspaceActionError

  const resetFormToCreate = (): void => {
    setEditingWorkspaceId(null)
    setName('')
    setColor(DEFAULT_WORKSPACE_COLOR)
    setIcon(DEFAULT_WORKSPACE_ICON)
    setLocalError(null)
    clearWorkspaceActionError()
  }

  const startEditingWorkspace = (workspace: WorkspaceSummary): void => {
    setConfirmDeleteId(null)
    setEditingWorkspaceId(workspace.id)
    setName(workspace.name)
    setColor(workspace.color)
    setIcon(workspace.icon)
    setLocalError(null)
    clearWorkspaceActionError()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (isSubmitting) return

    const trimmedName = name.trim()
    if (!trimmedName) {
      setLocalError('Escribe un nombre para el espacio de trabajo.')
      return
    }

    if (trimmedName.length > 32) {
      setLocalError('El nombre del espacio no puede superar los 32 caracteres.')
      return
    }

    const isDuplicate = workspaces.some(
      (workspace) =>
        workspace.id !== editingWorkspaceId &&
        workspace.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (isDuplicate) {
      setLocalError('Ya existe otro espacio con ese mismo nombre en este perfil.')
      return
    }

    setIsSubmitting(true)
    setLocalError(null)
    clearWorkspaceActionError()

    try {
      if (editingWorkspace) {
        const result = await updateWorkspace({
          workspaceId: editingWorkspace.id,
          name: trimmedName,
          color,
          icon
        })
        if (result.ok) {
          resetFormToCreate()
        }
      } else {
        const result = await createWorkspace({
          name: trimmedName,
          color,
          icon
        })
        if (result.ok) {
          if (result.workspace && switchOnCreate) {
            await switchWorkspace(result.workspace.id)
          }
          resetFormToCreate()
        }
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirmDelete = async (workspaceId: string): Promise<void> => {
    if (isSubmitting || !canDeleteWorkspaces) return
    setIsSubmitting(true)
    setLocalError(null)
    clearWorkspaceActionError()

    try {
      const result = await deleteWorkspace(workspaceId)
      if (result.ok) {
        setConfirmDeleteId(null)
        if (editingWorkspaceId === workspaceId) {
          resetFormToCreate()
        }
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-manager-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          void closeWorkspaceModal()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#e2e5ec] bg-[#ffffff] text-[#111827] shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)] dark:border-[#2a303d] dark:bg-[#161922] dark:text-[#f3f4f6] dark:shadow-[0_24px_64px_-20px_rgba(0,0,0,0.7)]">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-[#e2e5ec] bg-[#f8f9fb] px-6 py-4 dark:border-[#2a303d] dark:bg-[#111318]">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
            >
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="workspace-manager-title"
                  className="text-base font-semibold tracking-tight text-[#111827] dark:text-[#f3f4f6]"
                >
                  Espacios de trabajo
                </h2>
                <span className="rounded-full border border-[#e2e5ec] bg-[#ffffff] px-2 py-0.5 text-[11px] font-medium text-[#64748b] dark:border-[#2a303d] dark:bg-[#1c212d] dark:text-[#94a3b8]">
                  {workspaces.length} / {MAX_WORKSPACES_PER_PROFILE}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#64748b] dark:text-[#94a3b8]">
                Organiza las pestañas y grupos del perfil{' '}
                <span className="font-medium text-[#334155] dark:text-[#cbd5e1]">
                  {activeProfileName}
                </span>{' '}
                en contextos independientes.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void closeWorkspaceModal()}
            aria-label="Cerrar gestor de espacios"
            title="Cerrar (Escape)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo en 2 columnas */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#e2e5ec] overflow-y-auto md:grid-cols-[1.1fr_1fr] md:divide-x md:divide-y-0 md:overflow-hidden dark:divide-[#2a303d]">
          {/* Lista de espacios */}
          <section
            aria-label="Espacios del perfil actual"
            className="nexo-scrollbar flex min-h-0 flex-col gap-3 overflow-y-auto p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                Espacios del perfil
              </h3>
              <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                {workspaces.length === 1 ? '1 espacio' : `${workspaces.length} espacios`}
              </span>
            </div>

            <div className="space-y-2.5">
              {workspaces.map((workspace) => {
                const isActive = workspace.id === activeWorkspaceId
                const isEditingThis = workspace.id === editingWorkspaceId
                const isConfirmingDelete = workspace.id === confirmDeleteId

                return (
                  <div
                    key={workspace.id}
                    className={[
                      'rounded-xl border p-3.5 transition-all duration-150',
                      isActive
                        ? 'border-[#2563eb]/45 bg-[#f8fbff] dark:border-[#3b82f6]/50 dark:bg-[#1a2234]'
                        : isEditingThis
                          ? 'border-[#94a3b8] bg-[#f8f9fb] dark:border-[#475569] dark:bg-[#1d222e]'
                          : 'border-[#e2e5ec] bg-[#ffffff] hover:border-[#cfd6e4] dark:border-[#2a303d] dark:bg-[#1b202b] dark:hover:border-[#384154]'
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          aria-hidden="true"
                          style={{
                            backgroundColor: `${workspace.color}1a`,
                            color: workspace.color
                          }}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                        >
                          <WorkspaceIcon icon={workspace.icon} className="h-4 w-4" />
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                              {workspace.name}
                            </span>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-[#3b82f6]">
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                Activo
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                            {workspace.tabCount === 1
                              ? '1 pestaña abierta'
                              : `${workspace.tabCount} pestañas abiertas`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isConfirmingDelete ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 dark:border-rose-500/35 dark:bg-rose-950/35">
                        <span className="text-xs font-medium text-rose-700 dark:text-rose-200">
                          ¿Eliminar espacio y sus pestañas?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => void handleConfirmDelete(workspace.id)}
                            className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
                          >
                            Eliminar
                          </button>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-[#e2e5ec] bg-[#ffffff] px-2.5 py-1 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#e2e5ec]/70 pt-2.5 dark:border-[#2a303d]/70">
                        {!isActive && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => void switchWorkspace(workspace.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#2563eb] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                          >
                            Abrir
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => startEditingWorkspace(workspace)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-2.5 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140] dark:hover:text-[#f3f4f6]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Editar
                        </button>

                        <button
                          type="button"
                          disabled={!canDeleteWorkspaces || isSubmitting}
                          onClick={() => setConfirmDeleteId(workspace.id)}
                          title={
                            canDeleteWorkspaces
                              ? `Eliminar el espacio ${workspace.name}`
                              : 'Debe existir al menos un espacio en este perfil'
                          }
                          className={[
                            'inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors',
                            canDeleteWorkspaces
                              ? 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40'
                              : 'cursor-not-allowed text-[#94a3b8] opacity-60 dark:text-[#64748b]'
                          ].join(' ')}
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          {/* Formulario de creación / edición */}
          <section
            aria-label={editingWorkspace ? 'Editar espacio' : 'Crear nuevo espacio'}
            className="nexo-scrollbar flex min-h-0 flex-col gap-4 overflow-y-auto bg-[#fafbfd] p-5 dark:bg-[#13161f]"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                {editingWorkspace
                  ? `Editar espacio: ${editingWorkspace.name}`
                  : 'Crear nuevo espacio'}
              </h3>

              {editingWorkspace && (
                <button
                  type="button"
                  onClick={resetFormToCreate}
                  className="text-xs font-medium text-[#2563eb] hover:underline dark:text-[#60a5fa]"
                >
                  Cancelar edición
                </button>
              )}
            </div>

            <form
              onSubmit={(event) => void handleSubmit(event)}
              className="flex flex-col gap-4"
            >
              {/* Nombre */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="workspace-name-input"
                    className="text-xs font-medium text-[#334155] dark:text-[#cbd5e1]"
                  >
                    Nombre del espacio
                  </label>
                  <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                    {name.length}/32
                  </span>
                </div>
                <input
                  id="workspace-name-input"
                  type="text"
                  maxLength={32}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    if (localError) setLocalError(null)
                    if (workspaceActionError) clearWorkspaceActionError()
                  }}
                  placeholder="Ej. Investigación, Finanzas, Proyecto..."
                  autoComplete="off"
                  className="h-9 w-full rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-sm text-[#111827] placeholder-[#94a3b8] outline-none transition-all focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/20 dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6] dark:focus:ring-[#3b82f6]/25"
                />
              </div>

              {/* Color */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
                  Color del espacio
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {GROUP_COLORS.map((swatch) => {
                    const isSelected = color.toLowerCase() === swatch.toLowerCase()
                    const label = COLOR_LABELS[swatch] ?? swatch
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setColor(swatch)}
                        aria-label={`Seleccionar color ${label}`}
                        aria-pressed={isSelected}
                        title={label}
                        style={{ backgroundColor: swatch }}
                        className={[
                          'flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#13161f]',
                          isSelected
                            ? 'ring-2 ring-[#111827] ring-offset-2 dark:ring-[#f3f4f6] dark:ring-offset-[#13161f]'
                            : ''
                        ].join(' ')}
                      >
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Icono */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
                  Icono
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {WORKSPACE_ICONS.map((iconId) => {
                    const isSelected = icon === iconId
                    const label = ICON_LABELS[iconId]
                    return (
                      <button
                        key={iconId}
                        type="button"
                        onClick={() => setIcon(iconId)}
                        aria-label={`Icono ${label}`}
                        aria-pressed={isSelected}
                        title={label}
                        className={[
                          'flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors',
                          isSelected
                            ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                            : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#94a3b8] dark:hover:bg-[#232936]'
                        ].join(' ')}
                      >
                        <WorkspaceIcon
                          icon={iconId}
                          style={isSelected ? { color } : undefined}
                          className="h-4 w-4 shrink-0"
                        />
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Cambiar automáticamente al crear */}
              {!editingWorkspace && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#475569] dark:text-[#cbd5e1]">
                  <input
                    type="checkbox"
                    checked={switchOnCreate}
                    onChange={(event) => setSwitchOnCreate(event.target.checked)}
                    className="h-4 w-4 rounded border-[#cbd5e1] accent-[#2563eb] dark:border-[#384154] dark:accent-[#3b82f6]"
                  />
                  <span>Cambiar a este espacio al crearlo</span>
                </label>
              )}

              {/* Error */}
              {displayedError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-200"
                >
                  {displayedError}
                </div>
              )}

              {/* Enviar */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting || (!editingWorkspace && !canCreateMore)}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1d4ed8] active:bg-[#1e40af] disabled:cursor-not-allowed disabled:opacity-55 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                >
                  {editingWorkspace ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Guardar cambios</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {canCreateMore
                          ? 'Crear espacio'
                          : `Límite máximo (${MAX_WORKSPACES_PER_PROFILE}) alcanzado`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}
