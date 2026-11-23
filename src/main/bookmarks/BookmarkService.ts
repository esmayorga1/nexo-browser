import { randomUUID } from 'node:crypto'
import { DEFAULT_BOOKMARK_FOLDER, MAX_BOOKMARKS_PER_PROFILE } from '@shared/constants'
import type {
  AddBookmarkPayload,
  BookmarkActionResult,
  BookmarkItem,
  ToggleBookmarkPayload,
  UpdateBookmarkPayload
} from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import type { ProfileStoragePort } from '../persistence/StoragePort'

/**
 * Gestiona favoritos independientes por perfil con persistencia en disco.
 * Sin dependencias de Electron para ser 100% testeable en pruebas unitarias.
 */
export class BookmarkService {
  private readonly bookmarksByProfile = new Map<string, BookmarkItem[]>()
  private readonly loadedProfiles = new Set<string>()

  constructor(private readonly storage: ProfileStoragePort) {}

  public async ensureLoaded(profileId: string): Promise<void> {
    if (this.loadedProfiles.has(profileId)) {
      return
    }
    const stored = await this.storage.loadProfileBookmarks(profileId)
    this.bookmarksByProfile.set(
      profileId,
      stored.map((item) => ({ ...item }))
    )
    this.loadedProfiles.add(profileId)
  }

  public list(profileId: string): BookmarkItem[] {
    const bookmarks = this.bookmarksByProfile.get(profileId) ?? []
    return bookmarks.map((item) => ({ ...item }))
  }

  public async add(
    profileId: string,
    payload: AddBookmarkPayload
  ): Promise<BookmarkActionResult> {
    await this.ensureLoaded(profileId)

    if (!isAllowedRemoteUrl(payload.url)) {
      return {
        ok: false,
        error: 'Solo se pueden guardar favoritos con URLs http:// o https://.'
      }
    }

    const bookmarks = this.getOrCreateBookmarks(profileId)

    if (bookmarks.length >= MAX_BOOKMARKS_PER_PROFILE) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_BOOKMARKS_PER_PROFILE} favoritos en este perfil.`
      }
    }

    if (bookmarks.some((item) => item.url === payload.url)) {
      return {
        ok: false,
        error: 'Esta dirección ya está guardada en tus favoritos.'
      }
    }

    const cleanTitle = payload.title.trim() || payload.url
    const cleanFolder = payload.folder?.trim() || DEFAULT_BOOKMARK_FOLDER
    const safeFavicon =
      payload.favicon && isAllowedRemoteUrl(payload.favicon) ? payload.favicon : null

    const bookmark: BookmarkItem = {
      id: this.generateUniqueId(bookmarks),
      title: cleanTitle,
      url: payload.url,
      favicon: safeFavicon,
      folder: cleanFolder,
      createdAt: Date.now()
    }

    bookmarks.push(bookmark)
    await this.storage.saveProfileBookmarks(profileId, bookmarks)

    return {
      ok: true,
      bookmark: { ...bookmark },
      removed: false
    }
  }

  public async update(
    profileId: string,
    payload: UpdateBookmarkPayload
  ): Promise<BookmarkActionResult> {
    await this.ensureLoaded(profileId)

    const bookmarks = this.getOrCreateBookmarks(profileId)
    const target = bookmarks.find((item) => item.id === payload.bookmarkId)
    if (!target) {
      return {
        ok: false,
        error: 'No se encontró el favorito especificado.'
      }
    }

    if (payload.title !== undefined) {
      const cleanTitle = payload.title.trim()
      if (cleanTitle.length === 0) {
        return { ok: false, error: 'El título del favorito no puede estar vacío.' }
      }
      target.title = cleanTitle
    }

    if (payload.folder !== undefined) {
      const cleanFolder = payload.folder.trim()
      if (cleanFolder.length === 0) {
        return { ok: false, error: 'El nombre de la carpeta no puede estar vacío.' }
      }
      target.folder = cleanFolder
    }

    await this.storage.saveProfileBookmarks(profileId, bookmarks)

    return {
      ok: true,
      bookmark: { ...target }
    }
  }

  public async remove(
    profileId: string,
    bookmarkId: string
  ): Promise<BookmarkActionResult> {
    await this.ensureLoaded(profileId)

    const bookmarks = this.getOrCreateBookmarks(profileId)
    const index = bookmarks.findIndex((item) => item.id === bookmarkId)
    if (index === -1) {
      return {
        ok: false,
        error: 'No se encontró el favorito que intentas eliminar.'
      }
    }

    const [removed] = bookmarks.splice(index, 1)
    await this.storage.saveProfileBookmarks(profileId, bookmarks)

    return {
      ok: true,
      bookmark: { ...removed },
      removed: true
    }
  }

  public async toggleUrl(
    profileId: string,
    payload: ToggleBookmarkPayload
  ): Promise<BookmarkActionResult> {
    await this.ensureLoaded(profileId)

    if (!isAllowedRemoteUrl(payload.url)) {
      return {
        ok: false,
        error: 'Solo se pueden guardar en favoritos páginas web con protocolo http:// o https://.'
      }
    }

    const bookmarks = this.getOrCreateBookmarks(profileId)
    const existingIndex = bookmarks.findIndex((item) => item.url === payload.url)

    if (existingIndex !== -1) {
      const [removed] = bookmarks.splice(existingIndex, 1)
      await this.storage.saveProfileBookmarks(profileId, bookmarks)
      return {
        ok: true,
        bookmark: { ...removed },
        removed: true
      }
    }

    return this.add(profileId, {
      url: payload.url,
      title: payload.title.trim() || payload.url,
      favicon: payload.favicon ?? null
    })
  }

  public unloadProfile(profileId: string): void {
    this.bookmarksByProfile.delete(profileId)
    this.loadedProfiles.delete(profileId)
  }

  private getOrCreateBookmarks(profileId: string): BookmarkItem[] {
    let bookmarks = this.bookmarksByProfile.get(profileId)
    if (!bookmarks) {
      bookmarks = []
      this.bookmarksByProfile.set(profileId, bookmarks)
    }
    return bookmarks
  }

  private generateUniqueId(existing: BookmarkItem[]): string {
    let candidate = `bm-${randomUUID().slice(0, 8)}`
    while (existing.some((item) => item.id === candidate)) {
      candidate = `bm-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }
}
