import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type JSX,
  type MouseEvent as ReactMouseEvent
} from 'react'
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  RotateCw,
  Sparkles,
  X
} from 'lucide-react'
import {
  SIDE_PANEL_DEFAULT_WIDTH,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH,
  SIDE_PANEL_PRESETS
} from '@shared/constants'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

function clampPanelWidth(width: number): number {
  return Math.max(SIDE_PANEL_MIN_WIDTH, Math.min(SIDE_PANEL_MAX_WIDTH, Math.round(width)))
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase()
  } catch {
    return ''
  }
}

export function SidePanelHost(): JSX.Element | null {
  const sidePanel = useBrowserStore((state) => state.snapshot?.sidePanel ?? null)
  const toggleSidePanel = useBrowserStore((state) => state.toggleSidePanel)
  const navigateSidePanel = useBrowserStore((state) => state.navigateSidePanel)
  const setSidePanelWidth = useBrowserStore((state) => state.setSidePanelWidth)
  const setSidePanelBounds = useBrowserStore((state) => state.setSidePanelBounds)
  const sidePanelGoBack = useBrowserStore((state) => state.sidePanelGoBack)
  const sidePanelReload = useBrowserStore((state) => state.sidePanelReload)
  const sidePanelOpenInTab = useBrowserStore((state) => state.sidePanelOpenInTab)

  const panelViewportRef = useRef<HTMLDivElement | null>(null)
  const storeWidth = sidePanel?.width ?? SIDE_PANEL_DEFAULT_WIDTH
  const [localWidth, setLocalWidth] = useState<number>(storeWidth)
  const [isResizing, setIsResizing] = useState<boolean>(false)
  const [urlInput, setUrlInput] = useState<string>(sidePanel?.url ?? '')
  const [isEditingUrl, setIsEditingUrl] = useState<boolean>(false)
  const [navError, setNavError] = useState<string | null>(null)

  useEffect(() => {
    if (!isResizing) {
      setLocalWidth(storeWidth)
    }
  }, [storeWidth, isResizing])

  useEffect(() => {
    if (!isEditingUrl && sidePanel?.url) {
      setUrlInput(sidePanel.url)
    }
  }, [sidePanel?.url, isEditingUrl])

  useEffect(() => {
    if (!sidePanel?.isOpen) {
      return
    }
    const el = panelViewportRef.current
    if (!el) return

    let frameId: number | null = null
    const pushBounds = (): void => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
      }
      frameId = window.requestAnimationFrame(() => {
        frameId = null
        const rect = el.getBoundingClientRect()
        void setSidePanelBounds({
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        })
      })
    }

    pushBounds()
    const observer = new ResizeObserver(pushBounds)
    observer.observe(el)
    window.addEventListener('resize', pushBounds)

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
      }
      observer.disconnect()
      window.removeEventListener('resize', pushBounds)
    }
  }, [sidePanel?.isOpen, localWidth, setSidePanelBounds])

  if (!sidePanel?.isOpen) {
    return null
  }

  const currentHost = getHostname(sidePanel.url)

  const handleResizeStart = (event: ReactMouseEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = localWidth
    let latestWidth = startWidth

    setIsResizing(true)
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMove = (moveEvent: MouseEvent): void => {
      latestWidth = clampPanelWidth(startWidth + (startX - moveEvent.clientX))
      setLocalWidth(latestWidth)
    }

    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
      setIsResizing(false)
      void setSidePanelWidth(latestWidth)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleSubmitUrl = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = urlInput.trim()
    if (!trimmed) return
    setNavError(null)
    const result = await navigateSidePanel({ input: trimmed })
    if (!result.ok) {
      setNavError(result.error ?? 'No se pudo cargar esa dirección en el panel lateral.')
    } else {
      setIsEditingUrl(false)
    }
  }

  return (
    <aside
      style={{ width: `${localWidth}px` }}
      aria-label="Panel lateral de productividad e IA"
      className="nexo-chrome relative flex h-full shrink-0 flex-col border-l border-[#e2e5ec] bg-[#f6f8fc] dark:border-[#2a303d] dark:bg-[#141720]"
    >
      {/* Tirador izquierdo para redimensionar */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar panel lateral derecho"
        onMouseDown={handleResizeStart}
        title="Arrastrar para cambiar el ancho del panel lateral"
        className={[
          'absolute top-0 bottom-0 -left-1 z-20 w-2 cursor-col-resize transition-colors',
          isResizing
            ? 'bg-[#2563eb]/45 dark:bg-[#3b82f6]/45'
            : 'hover:bg-[#2563eb]/25 dark:hover:bg-[#3b82f6]/25'
        ].join(' ')}
      />

      {/* Cabecera del panel lateral */}
      <div className="space-y-2 border-b border-[#e2e5ec] px-2.5 py-2 dark:border-[#2a303d]">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-[#2563eb] dark:text-[#60a5fa]"
              aria-hidden="true"
            />
            <span className="truncate text-[12px] font-semibold text-[#0f172a] dark:text-[#f8fafc]">
              Panel rápido
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              disabled={!sidePanel.canGoBack}
              onClick={() => void sidePanelGoBack()}
              aria-label="Atrás en el panel lateral"
              title="Atrás"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e6eaf3] hover:text-[#0f172a] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#94a3b8] dark:hover:bg-[#252c3d] dark:hover:text-[#f8fafc]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void sidePanelReload()}
              aria-label="Recargar panel lateral"
              title="Recargar panel"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e6eaf3] hover:text-[#0f172a] dark:text-[#94a3b8] dark:hover:bg-[#252c3d] dark:hover:text-[#f8fafc]"
            >
              <RotateCw
                className={['h-3.5 w-3.5', sidePanel.isLoading ? 'animate-spin' : ''].join(' ')}
              />
            </button>

            <button
              type="button"
              onClick={() => void sidePanelOpenInTab()}
              aria-label="Abrir página del panel en pestaña principal"
              title="Abrir en pestaña principal"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-[#e6eaf3] hover:text-[#0f172a] dark:text-[#94a3b8] dark:hover:bg-[#252c3d] dark:hover:text-[#f8fafc]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void toggleSidePanel(false)}
              aria-label="Cerrar panel lateral"
              title="Cerrar panel lateral (Ctrl+Shift+A)"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748b] transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-[#94a3b8] dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Accesos rápidos de IA y productividad */}
        <div className="flex flex-wrap items-center gap-1">
          {SIDE_PANEL_PRESETS.map((preset) => {
            const presetHost = getHostname(preset.url)
            const isSelected = currentHost === presetHost || currentHost.endsWith(`.${presetHost}`)
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setNavError(null)
                  void navigateSidePanel({ input: preset.url })
                }}
                className={[
                  'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                  isSelected
                    ? 'border-[#2563eb]/50 bg-[#eaf1ff] text-[#1d4ed8] dark:border-[#3b82f6]/60 dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                    : 'border-[#dfe4ee] bg-[#ffffff] text-[#475569] hover:border-[#c8d2e5] hover:text-[#0f172a] dark:border-[#2a3142] dark:bg-[#1b202e] dark:text-[#cbd5e1] dark:hover:border-[#39435a] dark:hover:text-[#f8fafc]'
                ].join(' ')}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: preset.accentColor }}
                  className="h-1.5 w-1.5 rounded-full"
                />
                <span>{preset.label}</span>
              </button>
            )
          })}
        </div>

        {/* Mini barra de dirección del panel */}
        <form onSubmit={(event) => void handleSubmitUrl(event)} className="relative">
          <Globe
            className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[#94a3b8]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={urlInput}
            onFocus={() => setIsEditingUrl(true)}
            onBlur={() => setIsEditingUrl(false)}
            onChange={(event) => {
              setUrlInput(event.target.value)
              if (navError) setNavError(null)
            }}
            placeholder="Abrir cualquier sitio web en el panel..."
            aria-label="Dirección del panel lateral"
            className="h-7 w-full rounded-lg border border-[#dfe4ee] bg-[#ffffff] pr-2 pl-7 text-[11.5px] text-[#0f172a] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] dark:border-[#2a3142] dark:bg-[#1a1f2c] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6]"
          />
        </form>

        {navError && (
          <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
            {navError}
          </p>
        )}
      </div>

      {/* Contenedor donde Electron posiciona el WebContentsView del panel lateral */}
      <div
        ref={panelViewportRef}
        aria-label="Contenido del panel lateral"
        className="relative min-h-0 flex-1 bg-[#ffffff] dark:bg-[#111318]"
      />
    </aside>
  )
}
