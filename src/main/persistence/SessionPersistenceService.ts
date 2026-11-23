import type { PersistedProfileSession, ProfileStoragePort } from './StoragePort'

const DEFAULT_DEBOUNCE_MS = 350

export interface SessionPersistenceOptions {
  storage: ProfileStoragePort
  exportSession: (profileId: string) => PersistedProfileSession | null
  getLoadedProfileIds?: () => string[]
  debounceMs?: number
}

/**
 * Coordina el guardado automático con debounce por perfil hacia session.json
 * y ofrece volcado inmediato (flush) al cambiar de perfil o cerrar la aplicación.
 */
export class SessionPersistenceService {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly inFlight = new Map<string, Promise<void>>()
  private readonly cancelledProfiles = new Set<string>()
  private readonly debounceMs: number

  constructor(private readonly options: SessionPersistenceOptions) {
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS
  }

  public scheduleSave(profileId: string): void {
    if (this.cancelledProfiles.has(profileId)) {
      return
    }

    const existingTimer = this.timers.get(profileId)
    if (existingTimer) {
      clearTimeout(existingTimer)
    }

    const timer = setTimeout(() => {
      this.timers.delete(profileId)
      void this.flushProfile(profileId)
    }, this.debounceMs)

    this.timers.set(profileId, timer)
  }

  public async flushProfile(profileId: string): Promise<void> {
    const pendingTimer = this.timers.get(profileId)
    if (pendingTimer) {
      clearTimeout(pendingTimer)
      this.timers.delete(profileId)
    }

    if (this.cancelledProfiles.has(profileId)) {
      return
    }

    const previousWrite = this.inFlight.get(profileId) ?? Promise.resolve()

    const nextWrite = previousWrite
      .catch(() => {
        // Evitar que un fallo previo bloquee futuros guardados
      })
      .then(async () => {
        if (this.cancelledProfiles.has(profileId)) {
          return
        }
        const session = this.options.exportSession(profileId)
        if (!session) {
          return
        }
        await this.options.storage.saveProfileSession(profileId, session)
      })

    this.inFlight.set(profileId, nextWrite)

    try {
      await nextWrite
    } finally {
      if (this.inFlight.get(profileId) === nextWrite) {
        this.inFlight.delete(profileId)
      }
    }
  }

  public async flushAll(): Promise<void> {
    const profileIds = new Set<string>(this.timers.keys())
    if (this.options.getLoadedProfileIds) {
      for (const id of this.options.getLoadedProfileIds()) {
        profileIds.add(id)
      }
    }

    const tasks: Promise<void>[] = []
    for (const profileId of profileIds) {
      if (!this.cancelledProfiles.has(profileId)) {
        tasks.push(this.flushProfile(profileId))
      }
    }

    await Promise.allSettled(tasks)
  }

  public cancelProfile(profileId: string): void {
    this.cancelledProfiles.add(profileId)
    const pendingTimer = this.timers.get(profileId)
    if (pendingTimer) {
      clearTimeout(pendingTimer)
      this.timers.delete(profileId)
    }
  }
}
