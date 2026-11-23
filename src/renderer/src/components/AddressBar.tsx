import { useEffect, useRef, useState, type FormEvent, type JSX, type KeyboardEvent } from 'react'
import { AlertTriangle, Lock, Search, ShieldAlert, Star, Wrench, X } from 'lucide-react'
import { DEFAULT_SEARCH_ENGINE_ID, SEARCH_ENGINES } from '@shared/constants'
import { formatAddressBarUrl, getUrlSecurityLevel } from '@shared/url'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

export function AddressBar(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const addressError = useBrowserStore((state) => state.addressError)
  const addressBarFocusTick = useBrowserStore((state) => state.addressBarFocusTick)
  const navigateTab = useBrowserStore((state) => state.navigateTab)
  const clearAddressError = useBrowserStore((state) => state.clearAddressError)
  const toggleActiveTabBookmark = useBrowserStore(
    (state) => state.toggleActiveTabBookmark
  )
  const openSaveToolModal = useBrowserStore((state) => state.openSaveToolModal)

  const activeTab =
    snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null
  const activeUrl = activeTab?.url ?? ''
  const formattedUrl = formatAddressBarUrl(activeUrl)
  const securityLevel = getUrlSecurityLevel(activeUrl)
  const searchEngineId = snapshot?.searchEngineId ?? DEFAULT_SEARCH_ENGINE_ID
  const searchEngineName = SEARCH_ENGINES[searchEngineId].name
  const canBookmark = Boolean(activeTab && !activeTab.isInternal && activeTab.url)
  const isBookmarked = Boolean(
    canBookmark && snapshot?.bookmarks.some((b) => b.url === activeTab?.url)
  )
  const savedTool = canBookmark
    ? snapshot?.tools.items.find((item) => item.url === activeTab?.url) ?? null
    : null

  const inputRef = useRef<HTMLInputElement | null>(null)
  const [inputValue, setInputValue] = useState<string>(formattedUrl)
  const [isFocused, setIsFocused] = useState<boolean>(false)

  useEffect(() => {
    if (!isFocused) {
      setInputValue(formattedUrl)
    }
  }, [formattedUrl, activeTab?.id, isFocused])

  useEffect(() => {
    if (addressBarFocusTick === 0) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [addressBarFocusTick])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const result = await navigateTab(inputValue)
    if (result.ok) {
      inputRef.current?.blur()
    } else {
      inputRef.current?.focus()
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setInputValue(formattedUrl)
      clearAddressError()
      inputRef.current?.blur()
    }
  }

  const handleClear = (): void => {
    setInputValue('')
    clearAddressError()
    inputRef.current?.focus()
  }

  const renderSecurityIcon = (): JSX.Element => {
    if (addressError) {
      return (
        <span
          className="flex items-center text-rose-600 dark:text-rose-400"
          title={addressError}
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      )
    }

    if (securityLevel === 'secure') {
      return (
        <span
          className="flex items-center text-emerald-600 dark:text-emerald-400"
          title="Conexión segura (HTTPS)"
        >
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      )
    }

    if (securityLevel === 'insecure') {
      return (
        <span
          className="flex items-center text-amber-500 dark:text-amber-400"
          title="Conexión no segura (HTTP)"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      )
    }

    return (
      <span
        className="flex items-center text-[#64748b] dark:text-[#94a3b8]"
        title={`Buscar en ${searchEngineName} o escribir una dirección`}
      >
        <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </span>
    )
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="relative flex w-full items-center"
      role="search"
    >
      <div
        className={[
          'relative flex h-8 w-full items-center gap-2 overflow-hidden rounded-lg border px-2.5 transition-all duration-150',
          addressError
            ? 'border-rose-400 bg-rose-50/70 ring-2 ring-rose-500/20 dark:border-rose-500/70 dark:bg-rose-950/30 dark:ring-rose-500/25'
            : isFocused
              ? 'border-[#2563eb] bg-[#ffffff] ring-2 ring-[#2563eb]/20 dark:border-[#3b82f6] dark:bg-[#222733] dark:ring-[#3b82f6]/25'
              : 'border-[#e2e5ec] bg-[#ffffff]/90 hover:border-[#cfd5e2] dark:border-[#2a303d] dark:bg-[#1a1e28] dark:hover:border-[#374051]'
        ].join(' ')}
      >
        <div className="flex shrink-0 items-center justify-center pl-0.5">
          {renderSecurityIcon()}
        </div>

        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(event) => {
            setInputValue(event.target.value)
            if (addressError) {
              clearAddressError()
            }
          }}
          onFocus={(event) => {
            setIsFocused(true)
            const target = event.currentTarget
            window.requestAnimationFrame(() => {
              target.select()
            })
          }}
          onBlur={() => {
            setIsFocused(false)
          }}
          onKeyDown={handleKeyDown}
          placeholder={`Buscar en ${searchEngineName} o escribir una dirección web...`}
          aria-label="Barra de direcciones y búsqueda"
          aria-invalid={addressError ? true : undefined}
          spellCheck={false}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-[#111827] placeholder-[#64748b] outline-none select-text dark:text-[#f3f4f6] dark:placeholder-[#94a3b8]"
        />

        {addressError && (
          <div
            role="alert"
            title={addressError}
            className="flex max-w-[46%] shrink-0 items-center gap-1.5 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-900/50 dark:text-rose-200"
          >
            <span className="truncate">{addressError}</span>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={clearAddressError}
              aria-label="Cerrar aviso de dirección"
              title="Cerrar aviso"
              className="rounded p-0.5 text-rose-600 transition-colors hover:bg-rose-200/80 dark:text-rose-300 dark:hover:bg-rose-800/70"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {isFocused && inputValue.length > 0 && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleClear}
            aria-label="Limpiar barra de direcciones"
            title="Limpiar"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#e2e5ec]/70 hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#2a303d] dark:hover:text-[#f3f4f6]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {canBookmark && (
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void openSaveToolModal()}
              aria-label={
                savedTool
                  ? 'Editar página guardada en Herramientas'
                  : 'Guardar página actual en Herramientas'
              }
              aria-pressed={Boolean(savedTool)}
              title={
                savedTool
                  ? 'Guardada en Herramientas (haz clic para editar o cambiar categoría)'
                  : 'Guardar esta página en Herramientas'
              }
              className={[
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                savedTool
                  ? 'bg-[#eff4ff] text-[#2563eb] hover:bg-[#e0ebff] dark:bg-[#2563eb]/20 dark:text-[#60a5fa] dark:hover:bg-[#2563eb]/30'
                  : 'text-[#64748b] hover:bg-[#edf0f5] hover:text-[#2563eb] dark:text-[#94a3b8] dark:hover:bg-[#2a3140] dark:hover:text-[#60a5fa]'
              ].join(' ')}
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void toggleActiveTabBookmark()}
              aria-label={
                isBookmarked
                  ? 'Quitar página actual de favoritos'
                  : 'Añadir página actual a favoritos'
              }
              aria-pressed={isBookmarked}
              title={
                isBookmarked
                  ? 'Quitar de favoritos (Ctrl+D)'
                  : 'Añadir a favoritos (Ctrl+D)'
              }
              className={[
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                isBookmarked
                  ? 'text-amber-500 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/15'
                  : 'text-[#64748b] hover:bg-[#edf0f5] hover:text-[#2563eb] dark:text-[#94a3b8] dark:hover:bg-[#2a3140] dark:hover:text-[#60a5fa]'
              ].join(' ')}
            >
              <Star
                className={['h-3.5 w-3.5', isBookmarked ? 'fill-current' : ''].join(
                  ' '
                )}
                aria-hidden="true"
              />
            </button>
          </div>
        )}

        {activeTab?.isLoading && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] overflow-hidden bg-[#2563eb]/15 dark:bg-[#3b82f6]/15"
          >
            <div className="h-full w-1/2 animate-pulse bg-[#2563eb] dark:bg-[#3b82f6]" />
          </div>
        )}
      </div>
    </form>
  )
}
