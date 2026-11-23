import { useEffect, useState, type JSX } from 'react'
import { Bell, Camera, Clipboard, MapPin, Maximize } from 'lucide-react'
import type { ManagedPermissionType } from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

function extractHost(origin: string): string {
  try {
    const parsed = new URL(origin)
    return parsed.host || origin
  } catch {
    return origin
  }
}

function getPermissionPromptCopy(permission: ManagedPermissionType): string {
  switch (permission) {
    case 'media':
      return 'solicita acceso a cámara y micrófono'
    case 'geolocation':
      return 'solicita acceso a tu ubicación'
    case 'notifications':
      return 'solicita permiso para mostrar notificaciones'
    case 'clipboard-read':
      return 'solicita leer el portapapeles'
    case 'fullscreen':
      return 'solicita mostrar el contenido en pantalla completa'
  }
}

function PermissionIcon({
  permission
}: {
  permission: ManagedPermissionType
}): JSX.Element {
  switch (permission) {
    case 'media':
      return <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'geolocation':
      return <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'notifications':
      return <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'clipboard-read':
      return <Clipboard className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'fullscreen':
      return <Maximize className="h-4 w-4 shrink-0" aria-hidden="true" />
  }
}

export function PermissionPromptBar(): JSX.Element | null {
  const pendingPermission = useBrowserStore(
    (state) => state.snapshot?.pendingPermission ?? null
  )
  const respondPermission = useBrowserStore((state) => state.respondPermission)

  const [remember, setRemember] = useState<boolean>(true)

  useEffect(() => {
    setRemember(true)
  }, [pendingPermission?.requestId])

  if (!pendingPermission) {
    return null
  }

  const host = extractHost(pendingPermission.origin)
  const promptCopy = getPermissionPromptCopy(pendingPermission.permission)

  const handleDecision = (decision: 'allow' | 'deny'): void => {
    void respondPermission({
      requestId: pendingPermission.requestId,
      decision,
      remember
    })
  }

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label="Solicitud de permiso del sitio web"
      className="nexo-chrome flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#dbe6fb] bg-[#f4f8ff] px-4 py-2 text-xs text-[#111827] dark:border-[#243554] dark:bg-[#141c2c] dark:text-[#f3f4f6]"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2563eb]/12 text-[#2563eb] dark:bg-[#3b82f6]/20 dark:text-[#60a5fa]">
          <PermissionIcon permission={pendingPermission.permission} />
        </div>

        <p className="min-w-0 truncate text-[12.5px]">
          <span
            title={pendingPermission.origin}
            className="font-semibold text-[#111827] dark:text-[#f3f4f6]"
          >
            {host}
          </span>{' '}
          <span className="text-[#475569] dark:text-[#cbd5e1]">{promptCopy}</span>
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <label className="flex cursor-pointer items-center gap-1.5 text-[11.5px] text-[#475569] dark:text-[#cbd5e1]">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            className="h-3.5 w-3.5 rounded border-[#cbd5e1] accent-[#2563eb] dark:border-[#3b4459] dark:accent-[#3b82f6]"
          />
          <span>Recordar para este sitio</span>
        </label>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleDecision('deny')}
            className="inline-flex h-7 items-center rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-[#334155] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-[#2a303d] dark:bg-[#1e2432] dark:text-[#cbd5e1] dark:hover:border-rose-500/40 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
          >
            Bloquear
          </button>

          <button
            type="button"
            onClick={() => handleDecision('allow')}
            className="inline-flex h-7 items-center rounded-lg bg-[#2563eb] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] active:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
          >
            Permitir
          </button>
        </div>
      </div>
    </div>
  )
}
