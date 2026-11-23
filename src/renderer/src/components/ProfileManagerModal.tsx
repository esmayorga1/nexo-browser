import { useEffect, useState, type FormEvent, type JSX } from 'react'
import {
  Check,
  Moon,
  Pencil,
  Plus,
  Search,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Users,
  X
} from 'lucide-react'
import {
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_THEME,
  DEFAULT_SEARCH_ENGINE_ID,
  MAX_PROFILES,
  PROFILE_ACCENT_COLORS,
  PROFILE_PRESETS,
  SEARCH_ENGINES
} from '@shared/constants'
import type { ProfileSummary, SearchEngineId, ThemeMode } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

const COLOR_LABELS: Record<string, string> = {
  '#2563eb': 'Azul cobalto',
  '#059669': 'Verde esmeralda',
  '#7c3aed': 'Violeta',
  '#d97706': 'Ámbar',
  '#dc2626': 'Rojo carmesí',
  '#0891b2': 'Cian',
  '#db2777': 'Fucsia',
  '#475569': 'Gris pizarra'
}

const SEARCH_ENGINE_LIST = Object.values(SEARCH_ENGINES)

export function ProfileManagerModal(): JSX.Element | null {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isProfileModalOpen = useBrowserStore((state) => state.isProfileModalOpen)
  const profileActionError = useBrowserStore((state) => state.profileActionError)
  const closeProfileModal = useBrowserStore((state) => state.closeProfileModal)
  const switchProfile = useBrowserStore((state) => state.switchProfile)
  const createProfile = useBrowserStore((state) => state.createProfile)
  const updateProfile = useBrowserStore((state) => state.updateProfile)
  const deleteProfile = useBrowserStore((state) => state.deleteProfile)
  const clearProfileActionError = useBrowserStore((state) => state.clearProfileActionError)

  const profiles = snapshot?.profiles ?? []
  const activeProfileId = snapshot?.activeProfile.id ?? null

  const [editingProfileId, setEditingProfileId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState<string>('')
  const [accentColor, setAccentColor] = useState<string>(DEFAULT_PROFILE_ACCENT)
  const [theme, setTheme] = useState<ThemeMode>(DEFAULT_PROFILE_THEME)
  const [searchEngineId, setSearchEngineId] = useState<SearchEngineId>(
    DEFAULT_SEARCH_ENGINE_ID
  )
  const [switchOnCreate, setSwitchOnCreate] = useState<boolean>(true)
  const [localError, setLocalError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)

  useEffect(() => {
    if (!isProfileModalOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void closeProfileModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isProfileModalOpen, closeProfileModal])

  if (!isProfileModalOpen) {
    return null
  }

  const editingProfile =
    editingProfileId !== null
      ? profiles.find((profile) => profile.id === editingProfileId) ?? null
      : null

  const availablePresets = PROFILE_PRESETS.filter(
    (preset) =>
      !profiles.some(
        (profile) => profile.name.trim().toLowerCase() === preset.name.toLowerCase()
      )
  )

  const canCreateMore = profiles.length < MAX_PROFILES
  const canDeleteProfiles = profiles.length > 1
  const displayedError = localError ?? profileActionError

  const resetFormToCreate = (): void => {
    setEditingProfileId(null)
    setName('')
    setAccentColor(DEFAULT_PROFILE_ACCENT)
    setTheme(DEFAULT_PROFILE_THEME)
    setSearchEngineId(DEFAULT_SEARCH_ENGINE_ID)
    setLocalError(null)
    clearProfileActionError()
  }

  const startEditingProfile = (profile: ProfileSummary): void => {
    setConfirmDeleteId(null)
    setEditingProfileId(profile.id)
    setName(profile.name)
    setAccentColor(profile.accentColor)
    setTheme(profile.theme)
    setSearchEngineId(profile.searchEngineId)
    setLocalError(null)
    clearProfileActionError()
  }

  const handleQuickPreset = async (
    preset: (typeof PROFILE_PRESETS)[number]
  ): Promise<void> => {
    if (isSubmitting || !canCreateMore) return
    setIsSubmitting(true)
    setLocalError(null)
    clearProfileActionError()

    try {
      const result = await createProfile({
        name: preset.name,
        accentColor: preset.accentColor,
        theme: preset.theme,
        searchEngineId: preset.searchEngineId
      })

      if (result.ok && result.profile && switchOnCreate) {
        await switchProfile(result.profile.id)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (isSubmitting) return

    const trimmedName = name.trim()
    if (!trimmedName) {
      setLocalError('Escribe un nombre para el perfil.')
      return
    }

    if (trimmedName.length > 40) {
      setLocalError('El nombre del perfil no puede superar los 40 caracteres.')
      return
    }

    const isDuplicate = profiles.some(
      (profile) =>
        profile.id !== editingProfileId &&
        profile.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (isDuplicate) {
      setLocalError('Ya existe otro perfil con ese mismo nombre.')
      return
    }

    setIsSubmitting(true)
    setLocalError(null)
    clearProfileActionError()

    try {
      if (editingProfile) {
        const result = await updateProfile({
          profileId: editingProfile.id,
          name: trimmedName,
          accentColor,
          theme,
          searchEngineId
        })
        if (result.ok) {
          resetFormToCreate()
        }
      } else {
        const result = await createProfile({
          name: trimmedName,
          accentColor,
          theme,
          searchEngineId
        })
        if (result.ok) {
          if (result.profile && switchOnCreate) {
            await switchProfile(result.profile.id)
          }
          resetFormToCreate()
        }
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirmDelete = async (profileId: string): Promise<void> => {
    if (isSubmitting || !canDeleteProfiles) return
    setIsSubmitting(true)
    setLocalError(null)
    clearProfileActionError()

    try {
      const result = await deleteProfile(profileId)
      if (result.ok) {
        setConfirmDeleteId(null)
        if (editingProfileId === profileId) {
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
      aria-labelledby="profile-manager-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          void closeProfileModal()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#e2e5ec] bg-[#ffffff] text-[#111827] shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)] dark:border-[#2a303d] dark:bg-[#161922] dark:text-[#f3f4f6] dark:shadow-[0_24px_64px_-20px_rgba(0,0,0,0.7)]">
        {/* Cabecera del modal */}
        <div className="flex items-start justify-between gap-4 border-b border-[#e2e5ec] bg-[#f8f9fb] px-6 py-4 dark:border-[#2a303d] dark:bg-[#111318]">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
            >
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="profile-manager-title"
                  className="text-base font-semibold tracking-tight text-[#111827] dark:text-[#f3f4f6]"
                >
                  Perfiles independientes
                </h2>
                <span className="rounded-full border border-[#e2e5ec] bg-[#ffffff] px-2 py-0.5 text-[11px] font-medium text-[#64748b] dark:border-[#2a303d] dark:bg-[#1c212d] dark:text-[#94a3b8]">
                  {profiles.length} / {MAX_PROFILES}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#64748b] dark:text-[#94a3b8]">
                Cada perfil mantiene cookies, sesiones, pestañas, tema y motor de búsqueda totalmente aislados.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void closeProfileModal()}
            aria-label="Cerrar gestor de perfiles"
            title="Cerrar (Escape)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenido principal en dos columnas */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#e2e5ec] overflow-y-auto md:grid-cols-[1.15fr_1fr] md:divide-x md:divide-y-0 md:overflow-hidden dark:divide-[#2a303d]">
          {/* Columna izquierda: Lista de perfiles */}
          <section
            aria-label="Lista de perfiles existentes"
            className="nexo-scrollbar flex min-h-0 flex-col gap-3 overflow-y-auto p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                Perfiles configurados
              </h3>
              <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                {profiles.length === 1 ? '1 perfil' : `${profiles.length} perfiles`}
              </span>
            </div>

            <div className="space-y-2.5">
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfileId
                const isEditingThis = profile.id === editingProfileId
                const isConfirmingDelete = profile.id === confirmDeleteId
                const engineName = SEARCH_ENGINES[profile.searchEngineId].name

                return (
                  <div
                    key={profile.id}
                    className={[
                      'rounded-xl border p-3.5 transition-all duration-150',
                      isActive
                        ? 'border-[#2563eb]/45 bg-[#f8fbff] dark:border-[#3b82f6]/50 dark:bg-[#1a2234]'
                        : isEditingThis
                          ? 'border-[#94a3b8] bg-[#f8f9fb] dark:border-[#475569] dark:bg-[#1d222e]'
                          : 'border-[#e2e5ec] bg-[#ffffff] hover:border-[#cfd6e4] dark:border-[#2a303d] dark:bg-[#1b202b] dark:hover:border-[#384154]'
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: profile.accentColor }}
                          className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-black/5 dark:ring-white/10"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                              {profile.name}
                            </span>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-[#3b82f6]">
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                Activo
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 rounded-md bg-[#f1f4f9] px-2 py-0.5 text-[11px] font-medium text-[#475569] dark:bg-[#252b3b] dark:text-[#cbd5e1]">
                        {profile.tabCount === 1
                          ? '1 pestaña'
                          : `${profile.tabCount} pestañas`}
                      </span>
                    </div>

                    {/* Metadatos del perfil */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                      <span
                        title={`Partición aislada: ${profile.partition}`}
                        className="inline-flex items-center gap-1"
                      >
                        <Shield className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        Sesión independiente
                      </span>

                      <span className="inline-flex items-center gap-1">
                        {profile.theme === 'dark' ? (
                          <Moon className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Sun className="h-3 w-3" aria-hidden="true" />
                        )}
                        {profile.theme === 'dark' ? 'Oscuro' : 'Claro'}
                      </span>

                      <span className="inline-flex items-center gap-1">
                        <Search className="h-3 w-3" aria-hidden="true" />
                        {engineName}
                      </span>
                    </div>

                    {/* Acciones o confirmación inline de borrado */}
                    {isConfirmingDelete ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 dark:border-rose-500/35 dark:bg-rose-950/35">
                        <span className="text-xs font-medium text-rose-700 dark:text-rose-200">
                          ¿Eliminar perfil y sus cookies?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => void handleConfirmDelete(profile.id)}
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
                            onClick={() => void switchProfile(profile.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#2563eb] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                          >
                            Usar perfil
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => startEditingProfile(profile)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-2.5 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140] dark:hover:text-[#f3f4f6]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Editar
                        </button>

                        <button
                          type="button"
                          disabled={!canDeleteProfiles || isSubmitting}
                          onClick={() => setConfirmDeleteId(profile.id)}
                          title={
                            canDeleteProfiles
                              ? `Eliminar el perfil ${profile.name}`
                              : 'No se puede eliminar el único perfil existente'
                          }
                          className={[
                            'inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors',
                            canDeleteProfiles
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

          {/* Columna derecha: Formulario de creación / edición */}
          <section
            aria-label={editingProfile ? 'Editar perfil' : 'Crear nuevo perfil'}
            className="nexo-scrollbar flex min-h-0 flex-col gap-4 overflow-y-auto bg-[#fafbfd] p-5 dark:bg-[#13161f]"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                {editingProfile
                  ? `Editar perfil: ${editingProfile.name}`
                  : 'Crear nuevo perfil'}
              </h3>

              {editingProfile && (
                <button
                  type="button"
                  onClick={resetFormToCreate}
                  className="text-xs font-medium text-[#2563eb] hover:underline dark:text-[#60a5fa]"
                >
                  Cancelar edición
                </button>
              )}
            </div>

            {/* Plantillas rápidas en 1 clic */}
            {!editingProfile && availablePresets.length > 0 && canCreateMore && (
              <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-3 dark:border-[#2a303d] dark:bg-[#1a1f2a]">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#475569] dark:text-[#cbd5e1]">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" aria-hidden="true" />
                  <span>Plantillas rápidas (1 clic)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {availablePresets.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleQuickPreset(preset)}
                      title={`Crear perfil ${preset.name} (${preset.theme === 'dark' ? 'tema oscuro' : 'tema claro'}, ${SEARCH_ENGINES[preset.searchEngineId].name})`}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-2.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#2563eb]/50 hover:bg-[#eff4ff] disabled:opacity-60 dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#f3f4f6] dark:hover:border-[#3b82f6]/60 dark:hover:bg-[#263044]"
                    >
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: preset.accentColor }}
                        className="h-2.5 w-2.5 rounded-full"
                      />
                      <span>{preset.name}</span>
                      <Plus className="h-3 w-3 text-[#64748b] dark:text-[#94a3b8]" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form
              onSubmit={(event) => void handleSubmit(event)}
              className="flex flex-col gap-4"
            >
              {/* Nombre */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="profile-name-input"
                    className="text-xs font-medium text-[#334155] dark:text-[#cbd5e1]"
                  >
                    Nombre del perfil
                  </label>
                  <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                    {name.length}/40
                  </span>
                </div>
                <input
                  id="profile-name-input"
                  type="text"
                  maxLength={40}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    if (localError) setLocalError(null)
                    if (profileActionError) clearProfileActionError()
                  }}
                  placeholder="Ej. Trabajo, Desarrollo, Estudios..."
                  autoComplete="off"
                  className="h-9 w-full rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-sm text-[#111827] placeholder-[#94a3b8] outline-none transition-all focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/20 dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6] dark:focus:ring-[#3b82f6]/25"
                />
              </div>

              {/* Color de acento */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
                  Color identificativo
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {PROFILE_ACCENT_COLORS.map((color) => {
                    const isSelected = accentColor.toLowerCase() === color.toLowerCase()
                    const label = COLOR_LABELS[color] ?? color
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setAccentColor(color)}
                        aria-label={`Seleccionar color ${label}`}
                        aria-pressed={isSelected}
                        title={label}
                        style={{ backgroundColor: color }}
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

              {/* Tema del perfil */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
                  Tema visual
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    aria-pressed={theme === 'light'}
                    className={[
                      'flex h-9 items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-colors',
                      theme === 'light'
                        ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                        : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#94a3b8] dark:hover:bg-[#232936]'
                    ].join(' ')}
                  >
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                    Claro
                  </button>

                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    aria-pressed={theme === 'dark'}
                    className={[
                      'flex h-9 items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-colors',
                      theme === 'dark'
                        ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                        : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#94a3b8] dark:hover:bg-[#232936]'
                    ].join(' ')}
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    Oscuro
                  </button>
                </div>
              </div>

              {/* Motor de búsqueda */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
                  Motor de búsqueda predeterminado
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {SEARCH_ENGINE_LIST.map((engine) => {
                    const isSelected = searchEngineId === engine.id
                    return (
                      <button
                        key={engine.id}
                        type="button"
                        onClick={() => setSearchEngineId(engine.id)}
                        aria-pressed={isSelected}
                        className={[
                          'flex h-9 items-center justify-center rounded-lg border px-2 text-xs font-medium transition-colors',
                          isSelected
                            ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                            : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#94a3b8] dark:hover:bg-[#232936]'
                        ].join(' ')}
                      >
                        {engine.name}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Opción de cambiar automáticamente al crear */}
              {!editingProfile && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#475569] dark:text-[#cbd5e1]">
                  <input
                    type="checkbox"
                    checked={switchOnCreate}
                    onChange={(event) => setSwitchOnCreate(event.target.checked)}
                    className="h-4 w-4 rounded border-[#cbd5e1] accent-[#2563eb] dark:border-[#384154] dark:accent-[#3b82f6]"
                  />
                  <span>Cambiar a este perfil al crearlo</span>
                </label>
              )}

              {/* Mensaje de error */}
              {displayedError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-200"
                >
                  {displayedError}
                </div>
              )}

              {/* Botón de acción principal */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting || (!editingProfile && !canCreateMore)}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1d4ed8] active:bg-[#1e40af] disabled:cursor-not-allowed disabled:opacity-55 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                >
                  {editingProfile ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Guardar cambios</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {canCreateMore
                          ? 'Crear perfil'
                          : `Límite máximo (${MAX_PROFILES}) alcanzado`}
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
