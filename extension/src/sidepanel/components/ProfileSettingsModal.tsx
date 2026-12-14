import { useState, type JSX } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Keyboard,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X
} from 'lucide-react'
import {
  PROFILE_AVATAR_PRESETS,
  PROFILE_COLOR_PRESETS,
  reorderProfileIds,
  type ProfileStartupBehavior,
  type ProfileWindowMode
} from '../../services/profileManagerProtocol'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'
import { useProfileManagerStore } from '../../store/useProfileManagerStore'
import { ProfileAvatarIcon } from './ProfileAvatarIcon'

export function ProfileSettingsModal(): JSX.Element | null {
  const isOpen = useProfileManagerStore((s) => s.isSettingsOpen)
  const setOpen = useProfileManagerStore((s) => s.setSettingsOpen)
  const isBusy = useProfileManagerStore((s) => s.isBusy)
  const installationId = useProfileManagerStore((s) => s.installationId)
  const extensionId = useProfileManagerStore((s) => s.extensionId)
  const nativeConnected = useProfileManagerStore((s) => s.nativeConnected)
  const nativeError = useProfileManagerStore((s) => s.nativeError)
  const snapshot = useProfileManagerStore((s) => s.snapshot)
  const localPrefs = useProfileManagerStore((s) => s.localPrefs)
  const feedback = useProfileManagerStore((s) => s.feedback)
  const clearFeedback = useProfileManagerStore((s) => s.clearFeedback)

  const reconnectNative = useProfileManagerStore((s) => s.reconnectNative)
  const registerCurrentProfile = useProfileManagerStore((s) => s.registerCurrentProfile)
  const unregisterProfile = useProfileManagerStore((s) => s.unregisterProfile)
  const switchToProfile = useProfileManagerStore((s) => s.switchToProfile)
  const setWindowMode = useProfileManagerStore((s) => s.setWindowMode)
  const showAllWindowsTemporarily = useProfileManagerStore((s) => s.showAllWindowsTemporarily)
  const restoreAllWindows = useProfileManagerStore((s) => s.restoreAllWindows)
  const updateProfileMeta = useProfileManagerStore((s) => s.updateProfileMeta)
  const reorderProfiles = useProfileManagerStore((s) => s.reorderProfiles)
  const setManagerEnabled = useProfileManagerStore((s) => s.setManagerEnabled)
  const setStartupBehavior = useProfileManagerStore((s) => s.setStartupBehavior)
  const setWindowsAutostart = useProfileManagerStore((s) => s.setWindowsAutostart)
  const setShowTabCounters = useProfileManagerStore((s) => s.setShowTabCounters)
  const setShowCompactBarWhenUnregistered = useProfileManagerStore(
    (s) => s.setShowCompactBarWhenUnregistered
  )

  const openShortcutsSettings = useNexoExtensionStore((s) => s.openShortcutsSettings)

  const [newName, setNewName] = useState('Trabajo')
  const [newColor, setNewColor] = useState<string>(PROFILE_COLOR_PRESETS[0])
  const [newAvatar, setNewAvatar] = useState<string>('briefcase')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState<string>(PROFILE_COLOR_PRESETS[0])
  const [editAvatar, setEditAvatar] = useState<string>('user')
  const [copiedId, setCopiedId] = useState(false)

  if (!isOpen) return null

  const profiles = snapshot?.profiles ?? []
  const isCurrentRegistered = profiles.some((p) => p.installationId === installationId)
  const enabled = snapshot?.enabled ?? true
  const currentMode: ProfileWindowMode = snapshot?.mode ?? 'unified'
  const currentStartup: ProfileStartupBehavior = snapshot?.startupBehavior ?? 'keep_visible'
  const windowsAutostart = snapshot?.windowsAutostart ?? false

  const handleCopyExtensionId = async (): Promise<void> => {
    if (!extensionId) return
    try {
      await navigator.clipboard.writeText(extensionId)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 1800)
    } catch {
      // Ignorar si el portapapeles no está disponible
    }
  }

  const handleMoveProfile = (targetId: string, direction: 'up' | 'down'): void => {
    const ordered = profiles.map((p) => p.installationId)
    const nextOrder = reorderProfileIds(ordered, targetId, direction)
    if (nextOrder !== ordered) {
      void reorderProfiles(nextOrder)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configuración del Gestor unificado de perfiles"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2.5 backdrop-blur-[1px]"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-[380px] flex-col overflow-hidden rounded-xl border border-[#d6dbe5] bg-white text-[#0f172a] shadow-2xl dark:border-[#2e3545] dark:bg-[#151923] dark:text-[#f8fafc]"
      >
        {/* Encabezado */}
        <div className="flex items-center justify-between border-b border-[#e2e5ec] px-3 py-2.5 dark:border-[#242936]">
          <div className="min-w-0">
            <h2 className="truncate text-xs font-semibold">Gestor unificado de perfiles</h2>
            <p className="text-[10.5px] text-[#64748b] dark:text-[#94a3b8]">
              Control local de ventanas entre perfiles independientes de Chrome
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] hover:bg-[#eef2f7] hover:text-[#0f172a] dark:hover:bg-[#222838] dark:hover:text-white"
            aria-label="Cerrar configuración"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 space-y-3 overflow-y-auto px-3 py-2.5 text-[11.5px]">
          {feedback && (
            <div
              className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
                feedback.kind === 'error'
                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                  : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
              }`}
            >
              <span className="min-w-0 flex-1 leading-snug">{feedback.text}</span>
              <button type="button" onClick={clearFeedback} aria-label="Cerrar aviso">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* 1. Estado del componente nativo Profile Manager Host */}
          <section className="rounded-lg border border-[#e2e5ec] bg-[#f8fafc] p-2.5 dark:border-[#242936] dark:bg-[#111520]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium">
                {nativeConnected ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                )}
                <span>
                  {nativeConnected ? 'Componente nativo conectado' : 'Componente nativo desconectado'}
                </span>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void reconnectNative()}
                className="inline-flex items-center gap-1 rounded-md border border-[#cbd5e1] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#334155] hover:bg-[#eef2f7] dark:border-[#334155] dark:bg-[#1a2030] dark:text-[#e2e8f0] dark:hover:bg-[#252d40]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Reconectar</span>
              </button>
            </div>

            {nativeConnected ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#64748b] dark:text-[#94a3b8]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  Named Pipe ACL usuario
                </span>
                <span>Host v{snapshot?.hostVersion ?? '1.0.0'}</span>
                <span>{snapshot?.hiddenWindowsTotal ?? 0} oculta(s)</span>
              </div>
            ) : (
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#64748b] dark:text-[#94a3b8]">
                {nativeError ??
                  'Ejecuta el instalador de Windows (installer/profile-manager/Instalar-Gestor-Perfiles.cmd) pasando el ID de esta extensión.'}
              </p>
            )}

            {extensionId && (
              <div className="mt-2 flex items-center justify-between gap-1.5 rounded border border-[#e2e5ec] bg-white px-2 py-1 text-[10px] dark:border-[#242936] dark:bg-[#151923]">
                <span className="truncate font-mono text-[#475569] dark:text-[#94a3b8]">
                  ID: {extensionId}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyExtensionId()}
                  className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[#2563eb] hover:bg-[#eff6ff] dark:text-[#60a5fa] dark:hover:bg-[#1e293b]"
                >
                  {copiedId ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId ? 'Copiado' : 'Copiar ID'}</span>
                </button>
              </div>
            )}
          </section>

          {/* 2. Activación, Modo de ventanas y Recuperación */}
          <section className="space-y-2 rounded-lg border border-[#e2e5ec] p-2.5 dark:border-[#242936]">
            <div className="flex items-center justify-between">
              <span className="font-medium">Estado del gestor</span>
              <button
                type="button"
                disabled={!nativeConnected || isBusy}
                onClick={() => void setManagerEnabled(!enabled)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors disabled:opacity-50 ${
                  enabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-[#e2e8f0] text-[#334155] hover:bg-[#cbd5e1] dark:bg-[#242b3b] dark:text-[#cbd5e1]'
                }`}
              >
                <Power className="h-3 w-3" />
                <span>{enabled ? 'Activado' : 'Desactivado'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <span className="text-[10.5px] font-medium text-[#64748b] dark:text-[#94a3b8]">
                Modo de administración de ventanas
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'unified', label: 'Unificado', desc: '1 ventana visible' },
                    { id: 'traditional', label: 'Tradicional', desc: 'Múltiples ventanas' },
                    { id: 'recovery', label: 'Recuperación', desc: 'Restaurar todas' }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!nativeConnected || isBusy}
                    onClick={() => void setWindowMode(opt.id)}
                    className={`rounded-lg border px-1.5 py-1.5 text-center transition-colors disabled:opacity-50 ${
                      currentMode === opt.id
                        ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8] dark:border-[#60a5fa] dark:bg-[#1e293b] dark:text-[#93c5fd]'
                        : 'border-[#e2e5ec] bg-transparent text-[#334155] hover:bg-[#f1f5f9] dark:border-[#242936] dark:text-[#cbd5e1] dark:hover:bg-[#1e2433]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{opt.label}</div>
                    <div className="text-[9.5px] opacity-75">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={!nativeConnected || isBusy}
                onClick={() => void showAllWindowsTemporarily()}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#cbd5e1] px-2 py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#f1f5f9] disabled:opacity-50 dark:border-[#334155] dark:text-[#e2e8f0] dark:hover:bg-[#222838]"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Mostrar todas</span>
              </button>
              <button
                type="button"
                disabled={!nativeConnected || isBusy}
                onClick={() => void restoreAllWindows()}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-2 py-1.5 text-[11px] font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restaurar todas</span>
              </button>
            </div>
          </section>

          {/* 3. Registro explícito de este perfil de Chrome */}
          {!isCurrentRegistered && (
            <section className="space-y-2 rounded-lg border border-[#bfdbfe] bg-[#eff6ff]/70 p-2.5 dark:border-[#1e3a8a] dark:bg-[#172554]/30">
              <div className="font-semibold text-[#1e40af] dark:text-[#93c5fd]">
                Registrar explícitamente este perfil
              </div>
              <p className="text-[10.5px] text-[#475569] dark:text-[#cbd5e1]">
                Las ventanas no registradas jamás se ocultan automáticamente. Registra este perfil
                con un nombre, color e icono para incluirlo en el selector unificado.
              </p>

              <input
                type="text"
                maxLength={40}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nombre del perfil (ej. Trabajo, Personal, QA)"
                className="w-full rounded-md border border-[#cbd5e1] bg-white px-2 py-1 text-[11.5px] outline-none focus:border-[#2563eb] dark:border-[#334155] dark:bg-[#111520]"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {PROFILE_COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewColor(hex)}
                    className={`h-5 w-5 rounded-full border-2 ${
                      newColor === hex ? 'border-[#0f172a] scale-110 dark:border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Color ${hex}`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {PROFILE_AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setNewAvatar(preset.id)}
                    title={preset.label}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md border ${
                      newAvatar === preset.id
                        ? 'border-[#2563eb] bg-[#2563eb] text-white'
                        : 'border-[#cbd5e1] bg-white text-[#475569] dark:border-[#334155] dark:bg-[#151923] dark:text-[#cbd5e1]'
                    }`}
                  >
                    <ProfileAvatarIcon avatar={preset.id} className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!nativeConnected || isBusy || !newName.trim()}
                onClick={() => void registerCurrentProfile(newName, newColor, newAvatar)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Registrar este perfil en el gestor</span>
              </button>
            </section>
          )}

          {/* 4. Perfiles registrados: editar, ordenar y eliminar */}
          <section className="space-y-1.5 rounded-lg border border-[#e2e5ec] p-2.5 dark:border-[#242936]">
            <div className="flex items-center justify-between">
              <span className="font-medium">Perfiles registrados ({profiles.length})</span>
              <span className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                Aislamiento total por perfil
              </span>
            </div>

            {profiles.length === 0 ? (
              <p className="py-1 text-[10.5px] text-[#64748b] dark:text-[#94a3b8]">
                Aún no hay perfiles registrados en el coordinador local.
              </p>
            ) : (
              <div className="space-y-1.5">
                {profiles.map((profile, idx) => {
                  const isSelf = profile.installationId === installationId
                  const isEditing = editingId === profile.installationId

                  return (
                    <div
                      key={profile.installationId}
                      className="rounded-lg border border-[#e2e5ec] bg-[#f8fafc] p-2 dark:border-[#242936] dark:bg-[#111520]"
                    >
                      {isEditing ? (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            maxLength={40}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full rounded border border-[#cbd5e1] bg-white px-2 py-1 text-[11px] dark:border-[#334155] dark:bg-[#151923]"
                          />
                          <div className="flex flex-wrap gap-1">
                            {PROFILE_COLOR_PRESETS.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setEditColor(hex)}
                                className={`h-4 w-4 rounded-full border-2 ${
                                  editColor === hex
                                    ? 'border-[#0f172a] dark:border-white'
                                    : 'border-transparent'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {PROFILE_AVATAR_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setEditAvatar(preset.id)}
                                className={`inline-flex h-5 w-5 items-center justify-center rounded border ${
                                  editAvatar === preset.id
                                    ? 'border-[#2563eb] bg-[#2563eb] text-white'
                                    : 'border-[#cbd5e1] bg-white text-[#475569] dark:border-[#334155] dark:bg-[#151923] dark:text-[#cbd5e1]'
                                }`}
                              >
                                <ProfileAvatarIcon avatar={preset.id} className="h-3 w-3" />
                              </button>
                            ))}
                          </div>
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded px-2 py-0.5 text-[10.5px] text-[#64748b] hover:bg-black/5"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await updateProfileMeta(profile.installationId, {
                                  name: editName,
                                  color: editColor,
                                  avatar: editAvatar
                                })
                                setEditingId(null)
                              }}
                              className="rounded bg-[#2563eb] px-2 py-0.5 text-[10.5px] font-medium text-white hover:bg-[#1d4ed8]"
                            >
                              Guardar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            disabled={profile.status === 'disconnected' || isBusy}
                            onClick={() => void switchToProfile(profile.installationId)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-60"
                          >
                            <span
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white"
                              style={{ backgroundColor: profile.color }}
                            >
                              <ProfileAvatarIcon avatar={profile.avatar} className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 truncate font-medium">
                                <span className="truncate">{profile.name}</span>
                                {isSelf && (
                                  <span className="rounded bg-[#dbeafe] px-1 text-[9px] font-semibold text-[#1d4ed8] dark:bg-[#1e3a8a] dark:text-[#93c5fd]">
                                    Actual
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                                {profile.status === 'active'
                                  ? 'Activo'
                                  : profile.status === 'inactive'
                                    ? 'Conectado'
                                    : 'Desconectado'}{' '}
                                · {profile.tabCount} pestaña(s)
                              </div>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0 || isBusy}
                              onClick={() => handleMoveProfile(profile.installationId, 'up')}
                              title="Subir orden"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748b] hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === profiles.length - 1 || isBusy}
                              onClick={() => handleMoveProfile(profile.installationId, 'down')}
                              title="Bajar orden"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748b] hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(profile.installationId)
                                setEditName(profile.name)
                                setEditColor(profile.color)
                                setEditAvatar(profile.avatar)
                              }}
                              title="Editar nombre, color e icono"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#64748b] hover:bg-black/5 dark:hover:bg-white/10"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void unregisterProfile(profile.installationId)}
                              title="Quitar perfil del gestor (restaura sus ventanas)"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* 5. Preferencias de interfaz, inicio automático y atajos */}
          <section className="space-y-2 rounded-lg border border-[#e2e5ec] p-2.5 dark:border-[#242936]">
            <div className="font-medium">Preferencias y comportamiento</div>

            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="text-[11px] text-[#334155] dark:text-[#cbd5e1]">
                Mostrar contadores de pestañas en el selector
              </span>
              <input
                type="checkbox"
                checked={localPrefs.showTabCounters}
                onChange={(e) => void setShowTabCounters(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2563eb]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="text-[11px] text-[#334155] dark:text-[#cbd5e1]">
                Mostrar franja compacta sin perfiles registrados
              </span>
              <input
                type="checkbox"
                checked={localPrefs.showCompactBarWhenUnregistered}
                onChange={(e) => void setShowCompactBarWhenUnregistered(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2563eb]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="text-[11px] text-[#334155] dark:text-[#cbd5e1]">
                Iniciar coordinador automáticamente con Windows
              </span>
              <input
                type="checkbox"
                disabled={!nativeConnected || isBusy}
                checked={windowsAutostart}
                onChange={(e) => void setWindowsAutostart(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2563eb] disabled:opacity-40"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[10.5px] text-[#64748b] dark:text-[#94a3b8]">
                Comportamiento al iniciar Chrome
              </span>
              <select
                disabled={!nativeConnected || isBusy}
                value={currentStartup}
                onChange={(e) => void setStartupBehavior(e.target.value as ProfileStartupBehavior)}
                className="w-full rounded-md border border-[#cbd5e1] bg-white px-2 py-1 text-[11px] dark:border-[#334155] dark:bg-[#111520] disabled:opacity-50"
              >
                <option value="keep_visible">
                  Mantener todas las ventanas visibles hasta el primer cambio manual
                </option>
                <option value="apply_unified">
                  Preparar modo unificado al conectarse los perfiles
                </option>
                <option value="traditional">Iniciar siempre en modo tradicional</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => void openShortcutsSettings()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#cbd5e1] px-2.5 py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#f1f5f9] dark:border-[#334155] dark:text-[#e2e8f0] dark:hover:bg-[#222838]"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>Configurar atajos de teclado en Chrome</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
