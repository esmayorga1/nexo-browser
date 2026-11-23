import { useEffect, useState, type JSX } from 'react'
import { Check, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react'
import { DEFAULT_PROFILE_ACCENT, DEFAULT_PROFILE_NAME } from '@shared/constants'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

interface ProfileSwitcherProps {
  direction?: 'up' | 'down'
}

export function ProfileSwitcher({ direction = 'up' }: ProfileSwitcherProps): JSX.Element {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isProfileModalOpen = useBrowserStore((state) => state.isProfileModalOpen)
  const switchProfile = useBrowserStore((state) => state.switchProfile)
  const openProfileModal = useBrowserStore((state) => state.openProfileModal)

  const [isOpen, setIsOpen] = useState<boolean>(false)

  const activeProfile = snapshot?.activeProfile
  const profiles = snapshot?.profiles ?? []

  const activeName = activeProfile?.name ?? DEFAULT_PROFILE_NAME
  const activeAccent = activeProfile?.accentColor ?? DEFAULT_PROFILE_ACCENT

  useEffect(() => {
    if (isProfileModalOpen && isOpen) {
      setIsOpen(false)
    }
  }, [isProfileModalOpen, isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const handleSelectProfile = async (profileId: string): Promise<void> => {
    setIsOpen(false)
    if (profileId === activeProfile?.id) return
    await switchProfile(profileId)
  }

  const handleManageProfiles = async (): Promise<void> => {
    setIsOpen(false)
    await openProfileModal()
  }

  const dropdownPanel = isOpen ? (
    <div
      role="region"
      aria-label="Selector rápido de perfiles"
      className="overflow-hidden rounded-xl border border-[#e2e5ec] bg-[#ffffff] shadow-[0_4px_14px_-6px_rgba(15,23,42,0.12)] dark:border-[#2a303d] dark:bg-[#1b202b] dark:shadow-none"
    >
      <div className="flex items-center justify-between border-b border-[#e2e5ec]/80 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b] dark:border-[#2a303d]/80 dark:text-[#94a3b8]">
        <span>Perfiles</span>
        <span>{profiles.length}</span>
      </div>

      <div
        role="listbox"
        aria-label="Lista de perfiles disponibles"
        className="nexo-scrollbar max-h-48 space-y-0.5 overflow-y-auto p-1"
      >
        {profiles.map((profile) => {
          const isCurrent = profile.id === activeProfile?.id
          return (
            <button
              key={profile.id}
              type="button"
              role="option"
              aria-selected={isCurrent}
              onClick={() => void handleSelectProfile(profile.id)}
              className={[
                'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors',
                isCurrent
                  ? 'bg-[#eff4ff] font-medium text-[#1d4ed8] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                  : 'text-[#334155] hover:bg-[#f2f4f8] hover:text-[#111827] dark:text-[#cbd5e1] dark:hover:bg-[#252b39] dark:hover:text-[#f3f4f6]'
              ].join(' ')}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: profile.accentColor }}
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                />
                <span className="truncate">{profile.name}</span>
              </span>

              <span className="flex shrink-0 items-center gap-1.5">
                <span
                  title={
                    profile.tabCount === 1
                      ? '1 pestaña abierta'
                      : `${profile.tabCount} pestañas abiertas`
                  }
                  className={[
                    'rounded-md px-1.5 py-0.5 text-[10px] font-medium',
                    isCurrent
                      ? 'bg-[#dbeafe] text-[#1d4ed8] dark:bg-[#3b82f6]/25 dark:text-[#bfdbfe]'
                      : 'bg-[#eef1f6] text-[#64748b] dark:bg-[#282f3f] dark:text-[#94a3b8]'
                  ].join(' ')}
                >
                  {profile.tabCount}
                </span>

                {isCurrent && (
                  <Check
                    className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]"
                    aria-hidden="true"
                  />
                )}
              </span>
            </button>
          )
        })}
      </div>

      <div className="border-t border-[#e2e5ec]/80 p-1 dark:border-[#2a303d]/80">
        <button
          type="button"
          onClick={() => void handleManageProfiles()}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] font-medium text-[#475569] transition-colors hover:bg-[#f2f4f8] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#252b39] dark:hover:text-[#f3f4f6]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Gestionar perfiles</span>
        </button>
      </div>
    </div>
  ) : null

  return (
    <div className="flex flex-col gap-1.5">
      {direction === 'up' && dropdownPanel}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={`Cambiar de perfil. Perfil actual: ${activeName}`}
        title={`Perfil activo: ${activeName}. Haz clic para cambiar o gestionar perfiles`}
        className={[
          'flex h-8 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-[12px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:focus-visible:ring-[#3b82f6]',
          isOpen
            ? 'border-[#2563eb]/50 bg-[#ffffff] text-[#111827] dark:border-[#3b82f6]/60 dark:bg-[#222733] dark:text-[#f3f4f6]'
            : 'border-[#e2e5ec] bg-[#ffffff] text-[#334155] hover:border-[#cfd6e4] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#1d222e] dark:text-[#cbd5e1] dark:hover:border-[#384154] dark:hover:text-[#f3f4f6]'
        ].join(' ')}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            style={{ backgroundColor: activeAccent }}
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-black/5 dark:ring-white/10"
          />
          <span className="truncate">{activeName}</span>
        </span>

        {direction === 'up' ? (
          <ChevronUp
            aria-hidden="true"
            className={[
              'h-3.5 w-3.5 shrink-0 text-[#64748b] transition-transform duration-150 dark:text-[#94a3b8]',
              isOpen ? 'rotate-180' : ''
            ].join(' ')}
          />
        ) : (
          <ChevronDown
            aria-hidden="true"
            className={[
              'h-3.5 w-3.5 shrink-0 text-[#64748b] transition-transform duration-150 dark:text-[#94a3b8]',
              isOpen ? 'rotate-180' : ''
            ].join(' ')}
          />
        )}
      </button>

      {direction === 'down' && dropdownPanel}
    </div>
  )
}
