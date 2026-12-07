import type { JSX } from 'react'
import { Home, RotateCw, WifiOff } from 'lucide-react'
import type { TabErrorInfo } from '@shared/types'

interface ErrorBannerProps {
  error: TabErrorInfo
  onRetry: () => void
  onGoHome: () => void
}

function extractDomainLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    return parsed.hostname || rawUrl
  } catch {
    return rawUrl || 'el sitio solicitado'
  }
}

function describeFriendlyCause(error: TabErrorInfo): string {
  const code = error.errorDescription.toUpperCase()

  if (code.includes('INTERNET_DISCONNECTED')) {
    return 'Parece que no hay conexión a Internet en este momento. Comprueba tu red e inténtalo de nuevo.'
  }
  if (code.includes('NAME_NOT_RESOLVED')) {
    return 'No se encontró la dirección del servidor. Revisa que el dominio esté escrito correctamente.'
  }
  if (code.includes('CONNECTION_REFUSED')) {
    return 'El servidor rechazó la conexión. Puede que el servicio no esté disponible en este momento.'
  }
  if (code.includes('TIMED_OUT')) {
    return 'El sitio tardó demasiado en responder. Vuelve a intentarlo en unos segundos.'
  }
  if (code.includes('CERT_AUTHORITY_INVALID')) {
    return 'El certificado de seguridad del sitio no es reconocido por el almacén de confianza de Windows. Si estás en una red corporativa con firewall o inspección SSL (por ejemplo Fortinet), solicita instalar el certificado raíz actualizado en Windows.'
  }
  if (code.includes('CERT_') || code.includes('SSL')) {
    return 'No se pudo establecer una conexión segura con este sitio debido a un problema con su certificado.'
  }

  return 'No fue posible completar la carga de esta página. Comprueba la dirección o tu conexión e inténtalo nuevamente.'
}

export function ErrorBanner({
  error,
  onRetry,
  onGoHome
}: ErrorBannerProps): JSX.Element {
  const domain = extractDomainLabel(error.validatedURL)
  const friendlyMessage = describeFriendlyCause(error)

  return (
    <main
      role="alert"
      aria-label="Error al cargar la página"
      className="flex h-full w-full items-center justify-center bg-[#f8f9fb] px-6 py-10 text-[#111827] dark:bg-[#111318] dark:text-[#f3f4f6]"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#e2e5ec] bg-[#ffffff] p-8 shadow-[0_12px_32px_-16px_rgba(15,23,42,0.14)] dark:border-[#2a303d] dark:bg-[#161922] dark:shadow-none">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
          <WifiOff className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="text-lg font-semibold tracking-tight text-[#111827] dark:text-[#f3f4f6]">
          No se pudo acceder a {domain}
        </h1>

        <p className="mt-2 text-sm leading-6 text-[#64748b] dark:text-[#94a3b8]">
          {friendlyMessage}
        </p>

        <div className="mt-4 space-y-1.5 rounded-xl border border-[#e2e5ec] bg-[#f8f9fb] px-3.5 py-3 text-xs dark:border-[#2a303d] dark:bg-[#111318]">
          <div className="truncate font-medium text-[#334155] dark:text-[#cbd5e1]" title={error.validatedURL}>
            {error.validatedURL}
          </div>
          <div className="font-mono text-[11px] text-[#64748b] dark:text-[#94a3b8]">
            {error.errorDescription || 'ERR_FAILED'} (código {error.errorCode})
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#2563eb] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1d4ed8] active:bg-[#1e40af] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] dark:focus-visible:ring-offset-[#161922]"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            <span>Reintentar</span>
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-4 text-sm font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a303f] dark:hover:text-[#f3f4f6] dark:focus-visible:ring-[#3b82f6]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Ir a nueva pestaña</span>
          </button>
        </div>
      </div>
    </main>
  )
}
