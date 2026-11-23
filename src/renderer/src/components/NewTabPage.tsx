import { useState, type FormEvent, type JSX } from 'react'
import { ArrowRight, BookOpen, Code2, Globe, Search } from 'lucide-react'
import {
  APP_NAME,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_NAME,
  DEFAULT_SEARCH_ENGINE_ID,
  SEARCH_ENGINES
} from '@shared/constants'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

interface QuickLinkItem {
  name: string
  description: string
  url: string
  domain: string
  accentClass: string
  icon: 'search' | 'book' | 'code' | 'globe'
}

const QUICK_LINKS: QuickLinkItem[] = [
  {
    name: 'Google',
    description: 'Buscador web',
    url: 'https://www.google.com',
    domain: 'google.com',
    accentClass:
      'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
    icon: 'search'
  },
  {
    name: 'Wikipedia',
    description: 'Enciclopedia libre',
    url: 'https://es.wikipedia.org',
    domain: 'es.wikipedia.org',
    accentClass:
      'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300',
    icon: 'book'
  },
  {
    name: 'GitHub',
    description: 'Código y proyectos',
    url: 'https://github.com',
    domain: 'github.com',
    accentClass:
      'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400',
    icon: 'code'
  },
  {
    name: 'MDN Web Docs',
    description: 'Documentación web',
    url: 'https://developer.mozilla.org/es/',
    domain: 'developer.mozilla.org',
    accentClass:
      'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
    icon: 'globe'
  }
]

const SHORTCUTS = [
  { keys: 'Ctrl+T', label: 'Nueva pestaña' },
  { keys: 'Ctrl+W', label: 'Cerrar pestaña' },
  { keys: 'Ctrl+L', label: 'Barra de direcciones' },
  { keys: 'Ctrl+B', label: 'Barra lateral' }
] as const

function QuickLinkIcon({ kind }: { kind: QuickLinkItem['icon'] }): JSX.Element {
  switch (kind) {
    case 'search':
      return <Search className="h-4 w-4" aria-hidden="true" />
    case 'book':
      return <BookOpen className="h-4 w-4" aria-hidden="true" />
    case 'code':
      return <Code2 className="h-4 w-4" aria-hidden="true" />
    case 'globe':
      return <Globe className="h-4 w-4" aria-hidden="true" />
  }
}

export function NewTabPage(): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const navigateTab = useBrowserStore((state) => state.navigateTab)
  const addressError = useBrowserStore((state) => state.addressError)
  const clearAddressError = useBrowserStore((state) => state.clearAddressError)
  const [query, setQuery] = useState<string>('')

  const activeProfileName = snapshot?.activeProfile.name ?? DEFAULT_PROFILE_NAME
  const activeProfileAccent =
    snapshot?.activeProfile.accentColor ?? DEFAULT_PROFILE_ACCENT
  const searchEngineId = snapshot?.searchEngineId ?? DEFAULT_SEARCH_ENGINE_ID
  const searchEngineName = SEARCH_ENGINES[searchEngineId].name

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    await navigateTab(trimmed)
  }

  return (
    <main
      aria-label="Página de nueva pestaña"
      className="relative flex h-full w-full flex-col items-center justify-between overflow-y-auto bg-gradient-to-b from-[#ffffff] via-[#fafbfd] to-[#f5f6f8] px-6 py-10 text-[#111827] dark:from-[#13161e] dark:via-[#111318] dark:to-[#0e1015] dark:text-[#f3f4f6]"
    >
      {/* Halo decorativo sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-72 w-[540px] -translate-x-1/2 rounded-full bg-[#2563eb]/[0.05] blur-3xl dark:bg-[#3b82f6]/[0.08]"
      />

      <div className="relative z-10 flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-8">
        {/* Identidad minimalista de Nexo */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563eb] text-white shadow-[0_8px_24px_-6px_rgba(37,99,235,0.45)] dark:bg-[#3b82f6] dark:shadow-[0_8px_24px_-6px_rgba(59,130,246,0.35)]"
          >
            <svg
              viewBox="0 0 32 32"
              fill="none"
              className="h-8 w-8"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="8" cy="24" r="2.75" fill="currentColor" stroke="none" />
              <circle cx="24" cy="8" r="2.75" fill="currentColor" stroke="none" />
              <path d="M8 20.5V9.5L24 22.5V11.5" />
            </svg>
          </div>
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
            onSubmit={(event) => void handleSubmit(event)}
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

        {/* Tarjetas de acceso rápido */}
        <section
          aria-label="Accesos rápidos"
          className="grid w-full max-w-xl grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {QUICK_LINKS.map((item) => (
            <button
              key={item.url}
              type="button"
              onClick={() => void navigateTab(item.url)}
              title={`Abrir ${item.name} (${item.domain})`}
              className="group flex flex-col items-start gap-3 rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[#cfd6e4] hover:shadow-[0_8px_20px_-12px_rgba(15,23,42,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:border-[#2a303d] dark:bg-[#181c26] dark:hover:border-[#394256] dark:hover:bg-[#1e2330] dark:hover:shadow-none dark:focus-visible:ring-[#3b82f6]"
            >
              <div
                className={[
                  'flex h-9 w-9 items-center justify-center rounded-lg transition-transform duration-150 group-hover:scale-105',
                  item.accentClass
                ].join(' ')}
              >
                <QuickLinkIcon kind={item.icon} />
              </div>
              <div className="min-w-0 w-full">
                <div className="truncate text-[13px] font-semibold text-[#111827] dark:text-[#f3f4f6]">
                  {item.name}
                </div>
                <div className="truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                  {item.description}
                </div>
              </div>
            </button>
          ))}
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
