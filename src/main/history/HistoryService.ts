import { randomUUID } from 'node:crypto'
import { MAX_HISTORY_ENTRIES } from '@shared/constants'
import type { HistoryEntry } from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import type { ProfileStoragePort } from '../persistence/StoragePort'

const RECENT_VISIT_MERGE_WINDOW_MS = 60_000

export interface RecordVisitInput {
  url: string
  title: string
  favicon: string | null
}

/**
 * Gestiona el historial de navegación aislado por perfil con persistencia en disco.
 * Sin dependencias de Electron para ser 100% testeable en pruebas unitarias.
 */
export class HistoryService {
  private readonly entriesByProfile = new Map<string, HistoryEntry[]>()
  private readonly loadedProfiles = new Set<string>()
  private readonly writeQueueByProfile = new Map<string, Promise<void>>()

  constructor(private readonly storage: ProfileStoragePort) {}

  public async ensureLoaded(profileId: string): Promise<void> {
    if (this.loadedProfiles.has(profileId)) {
      return
    }
    const stored = await this.storage.loadProfileHistory(profileId)
    const sorted = [...stored]
      .sort((a, b) => b.visitedAt - a.visitedAt)
      .slice(0, MAX_HISTORY_ENTRIES)
    this.entriesByProfile.set(profileId, sorted)
    this.loadedProfiles.add(profileId)
  }

  public async recordVisit(profileId: string, visit: RecordVisitInput): Promise<void> {
    if (!isAllowedRemoteUrl(visit.url)) {
      return
    }

    await this.ensureLoaded(profileId)

    const entries = this.getOrCreateEntries(profileId)
    const now = Date.now()
    const cleanTitle = visit.title.trim() || visit.url
    const safeFavicon =
      visit.favicon !== null && isAllowedRemoteUrl(visit.favicon) ? visit.favicon : null

    const recentIndex = entries.findIndex(
      (entry) => entry.url === visit.url && now - entry.visitedAt <= RECENT_VISIT_MERGE_WINDOW_MS
    )

    if (recentIndex !== -1) {
      const existing = entries[recentIndex]
      const isOnlyMetadataRefresh = existing.title === existing.url && cleanTitle !== existing.url
      existing.title = cleanTitle
      if (safeFavicon !== null) {
        existing.favicon = safeFavicon
      }
      existing.visitedAt = now
      if (!isOnlyMetadataRefresh && recentIndex !== 0) {
        existing.visitCount += 1
      } else if (!isOnlyMetadataRefresh && existing.title === cleanTitle) {
        existing.visitCount += 1
      }

      if (recentIndex > 0) {
        entries.splice(recentIndex, 1)
        entries.unshift(existing)
      }
    } else {
      const newEntry: HistoryEntry = {
        id: this.generateUniqueId(entries),
        url: visit.url,
        title: cleanTitle,
        favicon: safeFavicon,
        visitedAt: now,
        visitCount: 1
      }
      entries.unshift(newEntry)
    }

    if (entries.length > MAX_HISTORY_ENTRIES) {
      entries.length = MAX_HISTORY_ENTRIES
    }

    await this.enqueueSave(profileId)
  }

  public async list(
    profileId: string,
    query?: string,
    limit = 200
  ): Promise<HistoryEntry[]> {
    await this.ensureLoaded(profileId)

    const entries = this.entriesByProfile.get(profileId) ?? []
    const safeLimit = Math.max(1, Math.min(limit, MAX_HISTORY_ENTRIES))
    const normalizedQuery = query?.trim().toLowerCase() ?? ''

    if (!normalizedQuery) {
      return entries.slice(0, safeLimit).map((entry) => ({ ...entry }))
    }

    const filtered: HistoryEntry[] = []
    for (const entry of entries) {
      if (
        entry.title.toLowerCase().includes(normalizedQuery) ||
        entry.url.toLowerCase().includes(normalizedQuery)
      ) {
        filtered.push({ ...entry })
        if (filtered.length >= safeLimit) {
          break
        }
      }
    }

    return filtered
  }

  public async deleteEntry(profileId: string, entryId: string): Promise<void> {
    await this.ensureLoaded(profileId)

    const entries = this.entriesByProfile.get(profileId)
    if (!entries) {
      return
    }

    const index = entries.findIndex((entry) => entry.id === entryId)
    if (index === -1) {
      return
    }

    entries.splice(index, 1)
    await this.enqueueSave(profileId)
  }

  public async clearProfile(profileId: string): Promise<void> {
    this.entriesByProfile.set(profileId, [])
    this.loadedProfiles.add(profileId)
    await this.enqueueSave(profileId)
  }

  public unloadProfile(profileId: string): void {
    this.entriesByProfile.delete(profileId)
    this.loadedProfiles.delete(profileId)
    this.writeQueueByProfile.delete(profileId)
  }

  private getOrCreateEntries(profileId: string): HistoryEntry[] {
    let entries = this.entriesByProfile.get(profileId)
    if (!entries) {
      entries = []
      this.entriesByProfile.set(profileId, entries)
    }
    return entries
  }

  private generateUniqueId(existing: HistoryEntry[]): string {
    let candidate = `hist-${randomUUID().slice(0, 8)}`
    while (existing.some((entry) => entry.id === candidate)) {
      candidate = `hist-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }

  private async enqueueSave(profileId: string): Promise<void> {
    const previous = this.writeQueueByProfile.get(profileId) ?? Promise.resolve()
    const next = previous
      .catch(() => {
        // Evitar que un error previo bloquee escrituras posteriores
      })
      .then(async () => {
        if (!this.loadedProfiles.has(profileId)) {
          return
        }
        const snapshot = (this.entriesByProfile.get(profileId) ?? []).map((entry) => ({
          ...entry
        }))
        await this.storage.saveProfileHistory(profileId, snapshot)
      })

    this.writeQueueByProfile.set(profileId, next)
    try {
      await next
    } finally {
      if (this.writeQueueByProfile.get(profileId) === next) {
        this.writeQueueByProfile.delete(profileId)
      }
    }
  }
}
