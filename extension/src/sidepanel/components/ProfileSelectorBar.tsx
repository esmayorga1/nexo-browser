import type { JSX } from 'react'
import { Eye, Plus, RotateCcw, SlidersHorizontal, Users } from 'lucide-react'
import { useProfileManagerStore } from '../../store/useProfileManagerStore'
import { ProfileAvatarIcon } from './ProfileAvatarIcon'

/**
 * Selector compacto de perfiles de Chrome integrado discretamente en el panel lateral.
 * Ocupa una sola fila (~34 px), muestra estado, color, avatar y contador opcional,
 * y ejecuta cambios únicamente ante clic manual explícito del usuario.
 */
export function ProfileSelectorBar(): JSX.Element | null {
  const isLoaded = useProfileManagerStore((s) => s.isLoaded)
  const isBusy = useProfileManagerStore((s) => s.isBusy)
  const installationId = useProfileManagerStore((s) => s.installationId)
  const nativeConnected = useProfileManagerStore((s) => s.nativeConnected)
  const snapshot = useProfileManagerStore((s) => s.snapshot)
  const localPrefs = useProfileManagerStore((s) => s.localPrefs)
  const switchToProfile = useProfileManagerStore((s) => s.switchToProfile)
  const showAllWindowsTemporarily = useProfileManagerStore((s) => s.showAllWindowsTemporarily)
  const restoreAllWindows = useProfileManagerStore((s) => s.restoreAllWindows)
  const setSettingsOpen = useProfileManagerStore((s) => s.setSettingsOpen)

  if (!isLoaded) return null

  const profiles = snapshot?.profiles ?? []
  const isCurrentRegistered = profiles.some((p) => p.installationId === installationId)
  const hiddenTotal = snapshot?.hiddenWindowsTotal ?? 0

  // Si no hay perfiles registrados y el usuario prefirió ocultar el acceso rápido, no ocupar espacio
  if (profiles.length === 0 && !localPrefs.showCompactBarWhenUnregistered) {
    return null
  }

  return (
    <div
      aria-label="Gestor de perfiles de Chrome"
      className="flex select-none items-center gap-1 border-t border-[#e2e5ec] bg-white/95 px-2 py-1 dark:border-[#242936] dark:bg-[#141822]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
        {profiles.length === 0 ? (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex h-6 items-center gap-1.5 rounded-md border border-dashed border-[#cbd5e1] px-2 text-[11px] font-medium text-[#475569] transition-colors hover:border-[#2563eb] hover:bg-[#eff6ff] hover:text-[#1d4ed8] dark:border-[#334155] dark:text-[#94a3b8] dark:hover:border-[#60a5fa] dark:hover:bg-[#1e293b] dark:hover:text-[#e2e8f0]"
            title="Configurar el Gestor unificado de perfiles de Chrome"
          >
            <Users className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {nativeConnected ? 'Registrar este perfil' : 'Gestor de perfiles (sin host)'}
            </span>
          </button>
        ) : (
          <>
            {profiles.map((profile) => {
              const isSelf = profile.installationId === installationId
              const isActive = profile.status === 'active'
              const isDisconnected = profile.status === 'disconnected'
              const statusLabel = isActive
                ? 'Activo'
                : isDisconnected
                  ? 'Desconectado'
                  : 'Inactivo (disponible)'

              return (
                <button
                  key={profile.installationId}
                  type="button"
                  disabled={isBusy || isDisconnected}
                  onClick={() => {
                    if (!isDisconnected) {
                      void switchToProfile(profile.installationId)
                    }
                  }}
                  title={`${profile.name}${isSelf ? ' (este perfil)' : ''} · ${statusLabel} · ${profile.tabCount} pestaña(s)`}
                  className={`group relative inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium transition-all ${
                    isActive
                      ? 'border-[#2563eb]/40 bg-[#eff6ff] text-[#0f172a] shadow-2xs dark:border-[#60a5fa]/45 dark:bg-[#1e293b] dark:text-[#f8fafc]'
                      : isDisconnected
                        ? 'cursor-not-allowed border-transparent bg-transparent text-[#94a3b8] opacity-60 dark:text-[#64748b]'
                        : 'border-transparent bg-[#f1f5f9]/80 text-[#334155] hover:border-[#cbd5e1] hover:bg-[#e2e8f0]/80 dark:bg-[#1c2231] dark:text-[#cbd5e1] dark:hover:border-[#334155] dark:hover:bg-[#252d40]'
                  }`}
                >
                  <span
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-white"
                    style={{ backgroundColor: profile.color }}
                  >
                    <ProfileAvatarIcon avatar={profile.avatar} className="h-2.5 w-2.5" />
                  </span>

                  <span className="max-w-[74px] truncate">{profile.name}</span>

                  {localPrefs.showTabCounters && !isDisconnected && (
                    <span className="rounded bg-black/5 px-1 text-[9.5px] tabular-nums text-[#64748b] dark:bg-white/10 dark:text-[#94a3b8]">
                      {profile.tabCount}
                    </span>
                  )}

                  {/* Indicador de estado: activo / inactivo / desconectado */}
                  <span
                    aria-label={statusLabel}
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      isActive
                        ? 'bg-emerald-500'
                        : isDisconnected
                          ? 'bg-slate-400 dark:bg-slate-600'
                          : 'bg-amber-400'
                    }`}
                  />
                </button>
              )
            })}

            {!isCurrentRegistered && nativeConnected && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="Registrar explícitamente este perfil en el gestor"
                className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-dashed border-[#cbd5e1] px-1.5 text-[10.5px] font-medium text-[#475569] hover:border-[#2563eb] hover:text-[#2563eb] dark:border-[#334155] dark:text-[#94a3b8] dark:hover:border-[#60a5fa] dark:hover:text-[#60a5fa]"
              >
                <Plus className="h-3 w-3" />
                <span>Este</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Acciones compactas de visibilidad y configuración */}
      <div className="flex shrink-0 items-center gap-0.5">
        {hiddenTotal > 0 && (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void showAllWindowsTemporarily()}
              title={`Mostrar temporalmente todas las ventanas (${hiddenTotal} oculta(s))`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void restoreAllWindows()}
              title="Restaurar todas las ventanas administradas (Recuperación)"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-amber-600 transition-colors hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/15"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          title="Configuración del Gestor unificado de perfiles (Alt+P)"
          aria-label="Configuración del Gestor de perfiles"
          className="relative inline-flex h-6 w-6 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#eef2f7] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222838] dark:hover:text-white"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span
            className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
              nativeConnected ? 'bg-emerald-500' : 'bg-rose-500'
            }`}
          />
        </button>
      </div>
    </div>
  )
}
