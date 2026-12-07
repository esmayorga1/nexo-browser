import { useEffect, useState, type JSX } from 'react'
import { Check, ChevronUp, Cpu, Moon, Timer } from 'lucide-react'
import { AUTO_SUSPEND_OPTIONS } from '@shared/constants'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'

function formatOptionLabel(mins: number): string {
  return mins === 0 ? 'Desactivado' : `${mins} min`
}

export function MemorySaverBar(): JSX.Element {
  const summary = useNexoExtensionStore((s) => s.memorySummary)
  const autoSuspendMinutes = useNexoExtensionStore((s) => s.persisted.settings.autoSuspendMinutes)
  const discardAllInactiveTabs = useNexoExtensionStore((s) => s.discardAllInactiveTabs)
  const setAutoSuspendMinutes = useNexoExtensionStore((s) => s.setAutoSuspendMinutes)

  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const close = (): void => setMenuOpen(false)
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  return (
    <footer className="relative flex select-none items-center justify-between gap-2 border-t border-[#e2e5ec]/90 bg-white px-2.5 py-1.5 text-[11px] dark:border-[#242936] dark:bg-[#151923]">
      <div
        className="flex min-w-0 items-center gap-1.5 text-[#64748b] dark:text-[#94a3b8]"
        title={`${summary.activeInRam} pestaña(s) activas en RAM · ${summary.suspendedCount} suspendida(s)`}
      >
        <Cpu className="h-3.5 w-3.5 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" aria-hidden="true" />
        <span className="truncate">
          <strong className="font-semibold text-[#0f172a] dark:text-[#f3f4f6]">
            {summary.activeInRam}
          </strong>{' '}
          RAM ·{' '}
          <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
            {summary.suspendedCount}
          </strong>{' '}
          suspendidas
        </span>
      </div>

      <div className="relative flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setMenuOpen((prev) => !prev)
          }}
          aria-haspopup="listbox"
          aria-expanded={menuOpen}
          aria-label="Auto-suspensión de pestañas inactivas"
          title="Auto-suspender pestañas inactivas"
          className={`inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[10.5px] font-medium transition-colors ${
            menuOpen
              ? 'bg-[#2563eb]/12 text-[#1d4ed8] dark:bg-[#3b82f6]/20 dark:text-[#93c5fd]'
              : 'bg-black/[0.045] text-[#475569] hover:bg-black/[0.08] hover:text-[#0f172a] dark:bg-white/[0.06] dark:text-[#cbd5e1] dark:hover:bg-white/[0.11] dark:hover:text-white'
          }`}
        >
          <Timer className="h-3 w-3 opacity-80" />
          <span>{autoSuspendMinutes === 0 ? 'Off' : `${autoSuspendMinutes}m`}</span>
          <ChevronUp
            className={`h-3 w-3 opacity-60 transition-transform duration-150 ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {menuOpen && (
          <div
            role="listbox"
            aria-label="Tiempo de auto-suspensión"
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 bottom-full z-50 mb-1.5 w-44 overflow-hidden rounded-xl border border-[#e2e5ec] bg-white p-1 shadow-xl ring-1 ring-black/[0.04] dark:border-[#2a3142] dark:bg-[#191e29] dark:ring-white/[0.05]"
          >
            <div className="px-2 py-1 text-[10px] font-medium text-[#94a3b8] dark:text-[#64748b]">
              Auto-suspender inactivas
            </div>
            <div className="space-y-0.5">
              {AUTO_SUSPEND_OPTIONS.map((mins) => {
                const selected = mins === autoSuspendMinutes
                return (
                  <button
                    key={mins}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setMenuOpen(false)
                      void setAutoSuspendMinutes(mins)
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                      selected
                        ? 'bg-[#2563eb]/10 font-medium text-[#1d4ed8] dark:bg-[#3b82f6]/20 dark:text-[#93c5fd]'
                        : 'text-[#334155] hover:bg-[#f1f5f9] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]'
                    }`}
                  >
                    <span>{formatOptionLabel(mins)}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={summary.eligibleToSuspendCount === 0}
          onClick={() => void discardAllInactiveTabs()}
          title="Suspender pestañas inactivas ahora para liberar RAM"
          className="inline-flex h-6 items-center gap-1 rounded-lg bg-emerald-600/10 px-2 text-[10.5px] font-medium text-emerald-700 transition-colors hover:bg-emerald-600/20 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
        >
          <Moon className="h-3 w-3" />
          <span>{summary.eligibleToSuspendCount}</span>
        </button>
      </div>
    </footer>
  )
}
