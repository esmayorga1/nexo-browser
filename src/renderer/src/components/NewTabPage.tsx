import { useMemo, useState, type FormEvent, type JSX } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react'
import {
  APP_NAME,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_NAME,
  DEFAULT_QUICK_LINKS,
  DEFAULT_SEARCH_ENGINE_ID,
  GROUP_COLORS,
  MAX_QUICK_LINKS_PER_PROFILE,
  SEARCH_ENGINES
} from '@shared/constants'
import type { QuickLinkItem } from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

const SHORTCUTS = [
  { keys: 'Ctrl+T', label: 'Nueva pestaña' },
  { keys: 'Ctrl+K', label: 'Paleta rápida' },
  { keys: 'Ctrl+Tab', label: 'Cambiar pestaña' },
  { keys: 'Ctrl+Shift+A', label: 'Panel IA' }
] as const

function extractHost(rawUrl: string): string {
  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl.trim())
    const parsed = new URL(hasScheme ? rawUrl.trim() : `https://${rawUrl.trim()}`)
    return parsed.hostname.replace(/^www\./, '')
  } catch {
    return rawUrl
  }
}

function normalizeQuickLinkUrl(rawUrl: string): { url: string; favicon: string | null } | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  if (!isAllowedRemoteUrl(candidate)) return null
  try {
    const parsed = new URL(candidate)
    const fav = `${parsed.origin}/favicon.ico`
    return {
      url: parsed.toString(),
      favicon: isAllowedRemoteUrl(fav) ? fav : null
    }
  } catch {
    return null
  }
}

function generateQuickLinkId(existing: readonly QuickLinkItem[]): string {
  let candidate = `ql-${Math.random().toString(36).slice(2, 10)}`
  while (existing.some((item) => item.id === candidate)) {
    candidate = `ql-${Math.random().toString(36).slice(2, 10)}`
  }
  return candidate
}

function QuickLinkFavicon({
  favicon,
  name,
  color
}: {
  favicon: string | null
  name: string
  color: string
}): JSX.Element {
  const [failed, setFailed] = useState<boolean>(false)

  if (favicon && !failed) {
    return (
      <img
        src={favicon}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-4.5 w-4.5 shrink-0 rounded-xs object-contain"
      />
    )
  }

  const initial = name.trim().charAt(0).toUpperCase()
  return initial ? (
    <span style={{ color }} className="text-sm font-bold">
      {initial}
    </span>
  ) : (
    <Globe style={{ color }} className="h-4 w-4" aria-hidden="true" />
  )
}

export function NewTabPage(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const navigateTab = useBrowserStore((state) => state.navigateTab)
  const setQuickLinks = useBrowserStore((state) => state.setQuickLinks)
  const addressError = useBrowserStore((state) => state.addressError)
  const clearAddressError = useBrowserStore((state) => state.clearAddressError)

  const [query, setQuery] = useState<string>('')
  const [isCustomizing, setIsCustomizing] = useState<boolean>(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false)
  const [formName, setFormName] = useState<string>('')
  const [formUrl, setFormUrl] = useState<string>('')
  const [formDescription, setFormDescription] = useState<string>('')
  const [formColor, setFormColor] = useState<string>(GROUP_COLORS[0])
  const [formFavicon, setFormFavicon] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const activeProfileName = snapshot?.activeProfile.name ?? DEFAULT_PROFILE_NAME
  const activeProfileAccent =
    snapshot?.activeProfile.accentColor ?? DEFAULT_PROFILE_ACCENT
  const searchEngineId = snapshot?.searchEngineId ?? DEFAULT_SEARCH_ENGINE_ID
  const searchEngineName = SEARCH_ENGINES[searchEngineId].name
  const quickLinks: QuickLinkItem[] =
    snapshot?.quickLinks ?? DEFAULT_QUICK_LINKS.map((item) => ({ ...item }))

  const canAddMore = quickLinks.length < MAX_QUICK_LINKS_PER_PROFILE

  // Sugerencias rápidas tomadas de Herramientas y Favoritos del perfil actual
  const suggestions = useMemo(() => {
    const existingUrls = new Set(quickLinks.map((item) => item.url))
    const list: { name: string; description: string; url: string; favicon: string | null }[] = []

    for (const tool of snapshot?.tools.items ?? []) {
      if (existingUrls.has(tool.url)) continue
      existingUrls.add(tool.url)
      list.push({
        name: tool.name,
        description: tool.description || extractHost(tool.url),
        url: tool.url,
        favicon: tool.favicon
      })
    }
    for (const bm of snapshot?.bookmarks ?? []) {
      if (existingUrls.has(bm.url)) continue
      existingUrls.add(bm.url)
      list.push({
        name: bm.title,
        description: extractHost(bm.url),
        url: bm.url,
        favicon: bm.favicon
      })
    }
    return list.slice(0, 8)
  }, [quickLinks, snapshot?.tools.items, snapshot?.bookmarks])

  const handleSubmitSearch = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    await navigateTab(trimmed)
  }

  const openAddForm = (): void => {
    setEditingId(null)
    setFormName('')
    setFormUrl('')
    setFormDescription('')
    setFormColor(GROUP_COLORS[quickLinks.length % GROUP_COLORS.length])
    setFormFavicon(null)
    setFormError(null)
    setIsFormOpen(true)
  }

  const openEditForm = (item: QuickLinkItem): void => {
    setEditingId(item.id)
    setFormName(item.name)
    setFormUrl(item.url)
    setFormDescription(item.description)
    setFormColor(item.color)
    setFormFavicon(item.favicon)
    setFormError(null)
    setIsFormOpen(true)
  }

  const closeForm = (): void => {
    setIsFormOpen(false)
    setEditingId(null)
    setFormError(null)
  }

  const handleSaveQuickLink = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const cleanName = formName.trim()
    if (!cleanName) {
      setFormError('Escribe un nombre para el acceso rápido.')
      return
    }

    const normalized = normalizeQuickLinkUrl(formUrl)
    if (!normalized) {
      setFormError('Ingresa una dirección web válida (http:// o https://).')
      return
    }

    const cleanDesc = formDescription.trim() || extractHost(normalized.url)
    const resolvedFavicon =
      formFavicon && isAllowedRemoteUrl(formFavicon) ? formFavicon : normalized.favicon

    if (editingId) {
      const updated = quickLinks.map((item) =>
        item.id === editingId
          ? {
              ...item,
              name: cleanName,
              url: normalized.url,
              description: cleanDesc,
              color: formColor,
              favicon: item.url === normalized.url ? resolvedFavicon : normalized.favicon
            }
          : item
      )
      await setQuickLinks(updated)
      closeForm()
      return
    }

    if (!canAddMore) {
      setFormError(`Puedes guardar hasta ${MAX_QUICK_LINKS_PER_PROFILE} accesos rápidos.`)
      return
    }

    const nextItem: QuickLinkItem = {
      id: generateQuickLinkId(quickLinks),
      name: cleanName,
      description: cleanDesc,
      url: normalized.url,
      color: formColor,
      favicon: resolvedFavicon
    }
    await setQuickLinks([...quickLinks, nextItem])
    closeForm()
  }

  const handleDeleteQuickLink = async (id: string): Promise<void> => {
    const next = quickLinks.filter((item) => item.id !== id)
    await setQuickLinks(next)
    if (editingId === id) {
      closeForm()
    }
  }

  const handleMoveQuickLink = async (index: number, delta: -1 | 1): Promise<void> => {
    const targetIndex = index + delta
    if (targetIndex < 0 || targetIndex >= quickLinks.length) return
    const copy = [...quickLinks]
    const [moved] = copy.splice(index, 1)
    copy.splice(targetIndex, 0, moved)
    await setQuickLinks(copy)
  }

  const handleResetDefaults = async (): Promise<void> => {
    await setQuickLinks(DEFAULT_QUICK_LINKS.map((item) => ({ ...item })))
    closeForm()
  }

  const handleAddFromSuggestion = async (suggestion: {
    name: string
    description: string
    url: string
    favicon: string | null
  }): Promise<void> => {
    if (!canAddMore) return
    const normalized = normalizeQuickLinkUrl(suggestion.url)
    if (!normalized) return
    const nextItem: QuickLinkItem = {
      id: generateQuickLinkId(quickLinks),
      name: suggestion.name.slice(0, 60),
      description: suggestion.description.slice(0, 80),
      url: normalized.url,
      color: GROUP_COLORS[quickLinks.length % GROUP_COLORS.length],
      favicon: suggestion.favicon ?? normalized.favicon
    }
    await setQuickLinks([...quickLinks, nextItem])
    closeForm()
  }

  return (
    <main
      aria-label="Página de nueva pestaña"
      className="nexo-scrollbar relative flex h-full w-full flex-col items-center justify-between overflow-y-auto bg-gradient-to-b from-[#ffffff] via-[#fafbfd] to-[#f5f6f8] px-6 py-10 text-[#111827] dark:from-[#13161e] dark:via-[#111318] dark:to-[#0e1015] dark:text-[#f3f4f6]"
    >
      {/* Halo decorativo sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-72 w-[540px] -translate-x-1/2 rounded-full bg-[#2563eb]/[0.05] blur-3xl dark:bg-[#3b82f6]/[0.08]"
      />

      <div className="relative z-10 flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-7">
        {/* Identidad minimalista de Nexo */}
        <div className="flex flex-col items-center gap-3 text-center">
          <img
            src="./icon.png"
            alt={APP_NAME}
            draggable={false}
            className="h-14 w-14 rounded-2xl shadow-[0_10px_24px_-8px_rgba(37,99,235,0.45)]"
          />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#f3f4f6]">
              {APP_NAME}
            </h1>
            <p className="text-sm text-[#64748b] dark:text-[#94a3b8]">
              Navegación limpia, rápida y organizada
            </p>
          </div>
          <div
            title={`Perfil activo: ${activeProfileName}`}
            className="inline-flex items-center gap-2 rounded-full border border-[#e2e5ec] bg-[#ffffff]/90 px-3 py-1 text-xs font-medium text-[#475569] shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#2a303d] dark:bg-[#1a1e28] dark:text-[#cbd5e1] dark:shadow-none"
          >
            <span
              aria-hidden="true"
              style={{ backgroundColor: activeProfileAccent }}
              className="h-2 w-2 shrink-0 rounded-full"
            />
            <span>Perfil {activeProfileName}</span>
          </div>
        </div>

        {/* Campo central de búsqueda y URL */}
        <div className="w-full max-w-xl">
          <form
            onSubmit={(event) => void handleSubmitSearch(event)}
            role="search"
            className="flex h-12 w-full items-center gap-2.5 rounded-2xl border border-[#e2e5ec] bg-[#ffffff] pr-2 pl-4 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.12)] transition-all duration-150 focus-within:border-[#2563eb] focus-within:ring-4 focus-within:ring-[#2563eb]/12 dark:border-[#2a303d] dark:bg-[#1a1e28] dark:shadow-none dark:focus-within:border-[#3b82f6] dark:focus-within:ring-[#3b82f6]/18"
          >
            <Search
              className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                if (addressError) {
                  clearAddressError()
                }
              }}
              placeholder={`Buscar en ${searchEngineName} o escribir una dirección web...`}
              aria-label={`Buscar en ${searchEngineName} o escribir una dirección web`}
              autoComplete="off"
              spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-[#111827] placeholder-[#64748b] outline-none dark:text-[#f3f4f6] dark:placeholder-[#94a3b8]"
            />
            <button
              type="submit"
              aria-label="Buscar o abrir dirección"
              title="Ir"
              className="flex h-8 items-center gap-1.5 rounded-xl bg-[#2563eb] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] active:bg-[#1e40af] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] dark:focus-visible:ring-offset-[#1a1e28]"
            >
              <span>Buscar</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>

          {addressError && (
            <p
              role="alert"
              className="mt-2.5 text-center text-xs font-medium text-rose-600 dark:text-rose-400"
            >
              {addressError}
            </p>
          )}
        </div>

        {/* Sección de accesos rápidos personalizables */}
        <section aria-label="Accesos rápidos" className="w-full max-w-xl space-y-3">
          {/* Cabecera discreta de personalización */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
              Accesos rápidos
            </span>

            <div className="flex items-center gap-1.5">
              {isCustomizing && (
                <button
                  type="button"
                  onClick={() => void handleResetDefaults()}
                  title="Restaurar los 4 accesos predeterminados"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#64748b] transition-colors hover:bg-[#e9edf5] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#1f2535] dark:hover:text-[#f3f4f6]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Restaurar</span>
                </button>
              )}

              {canAddMore && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#2563eb] transition-colors hover:bg-[#eff4ff] dark:text-[#60a5fa] dark:hover:bg-[#2563eb]/20"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar</span>
                </button>
              )}

              <button
                type="button"
                aria-pressed={isCustomizing}
                onClick={() => setIsCustomizing((prev) => !prev)}
                className={[
                  'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                  isCustomizing
                    ? 'bg-[#eff4ff] text-[#1d4ed8] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                    : 'text-[#64748b] hover:bg-[#e9edf5] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#1f2535] dark:hover:text-[#f3f4f6]'
                ].join(' ')}
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                <span>{isCustomizing ? 'Listo' : 'Personalizar'}</span>
              </button>
            </div>
          </div>

          {/* Formulario inline para agregar o editar un acceso rápido */}
          {isFormOpen && (
            <form
              onSubmit={(event) => void handleSaveQuickLink(event)}
              className="space-y-3 rounded-2xl border border-[#dce2ee] bg-[#ffffff] p-4 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)] dark:border-[#2a3142] dark:bg-[#181c26] dark:shadow-none"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#111827] dark:text-[#f3f4f6]">
                  {editingId ? 'Editar acceso rápido' : 'Nuevo acceso rápido'}
                </span>
                <button
                  type="button"
                  onClick={closeForm}
                  aria-label="Cerrar formulario de acceso rápido"
                  className="rounded-md p-1 text-[#64748b] hover:bg-[#edf0f5] dark:text-[#94a3b8] dark:hover:bg-[#252c3d]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  maxLength={60}
                  value={formName}
                  onChange={(event) => {
                    setFormName(event.target.value)
                    if (formError) setFormError(null)
                  }}
                  placeholder="Nombre (ej. ChatGPT, Gmail...)"
                  aria-label="Nombre del acceso rápido"
                  autoFocus
                  className="h-8.5 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-3 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] focus:bg-[#ffffff] dark:border-[#2a303d] dark:bg-[#111318] dark:text-[#f3f4f6] dark:focus:border-[#3b82f6]"
                />
                <input
                  type="text"
                  maxLength={4096}
                  value={formUrl}
                  onChange={(event) => {
                    setFormUrl(event.target.value)
                    if (formError) setFormError(null)
                  }}
                  placeholder="URL (ej. chatgpt.com)"
                  aria-label="Dirección web del acceso rápido"
                  className="h-8.5 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-3 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] focus:bg-[#ffffff] dark:border-[#2a303d] dark:bg-[#111318] dark:text-[#f3f4f6] dark:focus:border-[#3b82f6]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <input
                  type="text"
                  maxLength={80}
                  value={formDescription}
                  onChange={(event) => setFormDescription(event.target.value)}
                  placeholder="Descripción corta (opcional)"
                  aria-label="Descripción corta del acceso rápido"
                  className="h-8.5 min-w-[200px] flex-1 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-3 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] focus:bg-[#ffffff] dark:border-[#2a303d] dark:bg-[#111318] dark:text-[#f3f4f6] dark:focus:border-[#3b82f6]"
                />

                <div className="flex items-center gap-1.5">
                  {GROUP_COLORS.map((swatch) => {
                    const selected = formColor.toLowerCase() === swatch.toLowerCase()
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setFormColor(swatch)}
                        aria-label={`Color ${swatch}`}
                        style={{ backgroundColor: swatch }}
                        className={[
                          'flex h-4.5 w-4.5 items-center justify-center rounded-full transition-transform hover:scale-110',
                          selected
                            ? 'ring-2 ring-[#111827] ring-offset-1 dark:ring-[#f3f4f6] dark:ring-offset-[#181c26]'
                            : ''
                        ].join(' ')}
                      >
                        {selected && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Sugerencias rápidas desde Herramientas y Favoritos (solo al agregar nuevo) */}
              {!editingId && suggestions.length > 0 && (
                <div className="space-y-1.5 border-t border-[#eef1f6] pt-2.5 dark:border-[#252b3b]">
                  <span className="block text-[10.5px] font-medium text-[#64748b] dark:text-[#94a3b8]">
                    O añade en 1 clic desde tus Herramientas / Favoritos:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.map((sug) => (
                      <button
                        key={sug.url}
                        type="button"
                        onClick={() => void handleAddFromSuggestion(sug)}
                        className="inline-flex max-w-[170px] items-center gap-1.5 rounded-full border border-[#e2e5ec] bg-[#f8f9fb] px-2.5 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#2563eb]/50 hover:bg-[#eff4ff] hover:text-[#1d4ed8] dark:border-[#2a3142] dark:bg-[#131722] dark:text-[#cbd5e1] dark:hover:border-[#3b82f6]/60 dark:hover:text-[#93c5fd]"
                      >
                        <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{sug.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {formError && (
                <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeForm}
                  className="h-8 rounded-lg border border-[#e2e5ec] px-3 text-xs font-medium text-[#475569] hover:bg-[#f2f4f8] dark:border-[#2a303d] dark:text-[#cbd5e1] dark:hover:bg-[#23293a]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-8 rounded-lg bg-[#2563eb] px-3.5 text-xs font-semibold text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                >
                  {editingId ? 'Guardar cambios' : 'Añadir acceso'}
                </button>
              </div>
            </form>
          )}

          {/* Cuadrícula de tarjetas de acceso rápido */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {quickLinks.map((item, index) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isCustomizing) {
                    void navigateTab(item.url)
                  }
                }}
                onKeyDown={(event) => {
                  if (!isCustomizing && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault()
                    void navigateTab(item.url)
                  }
                }}
                title={
                  isCustomizing
                    ? `Editando ${item.name}`
                    : `Abrir ${item.name} (${extractHost(item.url)})`
                }
                className={[
                  'group relative flex flex-col items-start gap-3 rounded-xl border bg-[#ffffff] p-3.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:bg-[#181c26] dark:focus-visible:ring-[#3b82f6]',
                  isCustomizing
                    ? 'border-[#2563eb]/40 dark:border-[#3b82f6]/50'
                    : 'cursor-pointer border-[#e2e5ec] hover:-translate-y-0.5 hover:border-[#cfd6e4] hover:shadow-[0_8px_20px_-12px_rgba(15,23,42,0.16)] dark:border-[#2a303d] dark:hover:border-[#394256] dark:hover:bg-[#1e2330] dark:hover:shadow-none'
                ].join(' ')}
              >
                {/* Controles rápidos (siempre visibles en modo Personalizar o al hover) */}
                <div
                  onClick={(event) => event.stopPropagation()}
                  className={[
                    'absolute top-2 right-2 flex items-center gap-0.5 transition-opacity duration-150',
                    isCustomizing
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                  ].join(' ')}
                >
                  {isCustomizing && index > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMoveQuickLink(index, -1)}
                      aria-label={`Mover ${item.name} a la izquierda`}
                      title="Mover a la izquierda"
                      className="flex h-5 w-5 items-center justify-center rounded-md bg-[#f1f4f9] text-[#475569] hover:bg-[#e2e7f0] hover:text-[#111827] dark:bg-[#242a3a] dark:text-[#cbd5e1] dark:hover:bg-[#31394f]"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                  )}
                  {isCustomizing && index < quickLinks.length - 1 && (
                    <button
                      type="button"
                      onClick={() => void handleMoveQuickLink(index, 1)}
                      aria-label={`Mover ${item.name} a la derecha`}
                      title="Mover a la derecha"
                      className="flex h-5 w-5 items-center justify-center rounded-md bg-[#f1f4f9] text-[#475569] hover:bg-[#e2e7f0] hover:text-[#111827] dark:bg-[#242a3a] dark:text-[#cbd5e1] dark:hover:bg-[#31394f]"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditForm(item)}
                    aria-label={`Editar acceso ${item.name}`}
                    title="Editar"
                    className="flex h-5 w-5 items-center justify-center rounded-md bg-[#f1f4f9] text-[#475569] hover:bg-[#e2e7f0] hover:text-[#111827] dark:bg-[#242a3a] dark:text-[#cbd5e1] dark:hover:bg-[#31394f]"
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteQuickLink(item.id)}
                    aria-label={`Eliminar acceso ${item.name}`}
                    title="Eliminar"
                    className="flex h-5 w-5 items-center justify-center rounded-md bg-[#f1f4f9] text-[#64748b] hover:bg-rose-100 hover:text-rose-600 dark:bg-[#242a3a] dark:text-[#94a3b8] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>

                <div
                  style={{ backgroundColor: `${item.color}18` }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg transition-transform duration-150 group-hover:scale-105"
                >
                  <QuickLinkFavicon favicon={item.favicon} name={item.name} color={item.color} />
                </div>

                <div className="min-w-0 w-full">
                  <div className="truncate text-[13px] font-semibold text-[#111827] dark:text-[#f3f4f6]">
                    {item.name}
                  </div>
                  <div className="truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                    {item.description || extractHost(item.url)}
                  </div>
                </div>
              </div>
            ))}

            {/* Tarjeta rápida para agregar nuevo acceso si estás personalizando o si la lista está vacía */}
            {canAddMore && (isCustomizing || quickLinks.length === 0) && (
              <button
                type="button"
                onClick={openAddForm}
                className="flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8f9fc]/60 p-3.5 text-xs font-medium text-[#64748b] transition-colors hover:border-[#2563eb] hover:bg-[#eff4ff]/50 hover:text-[#2563eb] dark:border-[#323b50] dark:bg-[#151923]/60 dark:text-[#94a3b8] dark:hover:border-[#3b82f6] dark:hover:text-[#60a5fa]"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>Agregar acceso</span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Resumen discreto de atajos */}
      <footer
        aria-label="Atajos de teclado"
        className="relative z-10 mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[#64748b] dark:text-[#94a3b8]"
      >
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.keys} className="flex items-center gap-1.5">
            <kbd className="rounded-md border border-[#e2e5ec] bg-[#ffffff] px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#334155] shadow-[0_1px_0_rgba(15,23,42,0.04)] dark:border-[#2a303d] dark:bg-[#1b202c] dark:text-[#cbd5e1] dark:shadow-none">
              {shortcut.keys}
            </kbd>
            <span>{shortcut.label}</span>
          </div>
        ))}
      </footer>
    </main>
  )
}
