import { app, session, type Session } from 'electron'
import { randomUUID } from 'node:crypto'
import {
  DEFAULT_AUTO_SUSPEND_MINUTES,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_NAME,
  DEFAULT_PROFILE_THEME,
  DEFAULT_QUICK_LINKS,
  DEFAULT_SEARCH_ENGINE_ID,
  DEFAULT_SIDE_PANEL_URL,
  DEFAULT_WORKSPACE_ID,
  MAX_PROFILES,
  PROFILE_ACCENT_COLORS,
  SIDE_PANEL_DEFAULT_WIDTH,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH
} from '@shared/constants'
import type {
  AddFavoritePayload,
  ClearBrowsingDataPayload,
  CreateProfilePayload,
  FavoriteActionResult,
  FavoriteShortcut,
  ProfileActionResult,
  ProfileConfig,
  ProfileRecord,
  ProfileSummary,
  QuickLinkItem,
  ReorderFavoritePayload,
  ThemeMode,
  UpdateFavoritePayload,
  UpdateProfilePayload
} from '@shared/types'
import {
  filterFavoritesForWorkspace,
  MAX_FAVORITE_SHORTCUTS,
  MAX_FAVORITE_SHORTCUTS_TOTAL,
  normalizeFavoriteUrl,
  reorderFavoriteList,
  resolveFavoriteFavicon
} from '@shared/favorites'
import { isAllowedRemoteUrl } from '@shared/url'
import { resolveSearchEngineUrl } from '../config/AppConfigService'
import { sanitizeBrowserUserAgent } from '../navigation/userAgent'
import { persistSessionForCleanShutdown } from './sessionCookiePersistence'
import type { DownloadService } from '../downloads/DownloadService'
import type { PermissionService } from '../permissions/PermissionService'
import type { ProfileStoragePort } from '../persistence/StoragePort'

const DEFAULT_PROFILE_PARTITION = `persist:profile-${DEFAULT_PROFILE_ID}`

function isAllowedPermissionOrigin(rawOrigin: string | undefined): boolean {
  if (!rawOrigin) {
    return false
  }
  return isAllowedRemoteUrl(rawOrigin)
}

function createDefaultProfileConfig(): ProfileConfig {
  return {
    theme: DEFAULT_PROFILE_THEME,
    searchEngineId: DEFAULT_SEARCH_ENGINE_ID
  }
}

export interface DeleteProfileResult {
  ok: boolean
  error?: string
  nextActiveProfileId?: string
}

export interface ProfileSessionIntegrations {
  permissionService?: PermissionService
  downloadService?: DownloadService
}

/**
 * Gestiona múltiples perfiles independientes de Nexo, su configuración persistida
 * y el aislamiento/endurecimiento de cada partición de sesión de Electron.
 */
export class ProfileSessionService {
  private profiles: ProfileRecord[] = []
  private readonly configs = new Map<string, ProfileConfig>()
  private activeProfileId: string = DEFAULT_PROFILE_ID
  private readonly hardenedPartitions = new Set<string>()

  constructor(
    private readonly storage: ProfileStoragePort,
    private readonly integrations?: ProfileSessionIntegrations
  ) {}

  public async initialize(preferredActiveProfileId?: string): Promise<void> {
    const storedProfiles = await this.storage.listProfiles()

    if (storedProfiles.length === 0) {
      const defaultRecord: ProfileRecord = {
        id: DEFAULT_PROFILE_ID,
        name: DEFAULT_PROFILE_NAME,
        partition: DEFAULT_PROFILE_PARTITION,
        accentColor: DEFAULT_PROFILE_ACCENT,
        createdAt: Date.now()
      }
      const defaultConfig = createDefaultProfileConfig()

      this.profiles = [defaultRecord]
      this.configs.set(defaultRecord.id, defaultConfig)

      await this.storage.saveProfiles(this.profiles)
      await this.storage.saveProfileConfig(defaultRecord.id, defaultConfig)
    } else {
      this.profiles = storedProfiles.map((record) => ({ ...record }))
      this.configs.clear()

      for (const record of this.profiles) {
        const storedConfig = await this.storage.loadProfileConfig(record.id)
        if (storedConfig) {
          this.configs.set(record.id, { ...storedConfig })
        } else {
          const fallbackConfig = createDefaultProfileConfig()
          this.configs.set(record.id, fallbackConfig)
          await this.storage.saveProfileConfig(record.id, fallbackConfig)
        }
      }
    }

    const hasPreferred =
      Boolean(preferredActiveProfileId) &&
      this.profiles.some((profile) => profile.id === preferredActiveProfileId)

    this.activeProfileId = hasPreferred ? preferredActiveProfileId! : this.profiles[0].id

    // Endurecer de inmediato la sesión del perfil activo
    this.getActiveSession()
  }

  public listProfiles(getTabCount?: (profileId: string) => number): ProfileSummary[] {
    return this.profiles.map((record) => this.toSummary(record, getTabCount))
  }

  public getActiveProfile(getTabCount?: (profileId: string) => number): ProfileSummary {
    const record =
      this.findProfileRecord(this.activeProfileId) ??
      this.profiles[0] ?? {
        id: DEFAULT_PROFILE_ID,
        name: DEFAULT_PROFILE_NAME,
        partition: DEFAULT_PROFILE_PARTITION,
        accentColor: DEFAULT_PROFILE_ACCENT,
        createdAt: 0
      }

    return this.toSummary(record, getTabCount)
  }

  public getProfileById(
    profileId: string,
    getTabCount?: (profileId: string) => number
  ): ProfileSummary | null {
    const record = this.findProfileRecord(profileId)
    return record ? this.toSummary(record, getTabCount) : null
  }

  public getSessionForProfile(profileId: string): Session {
    const record = this.findProfileRecord(profileId)
    if (!record) {
      throw new Error(`No existe un perfil registrado con identificador "${profileId}".`)
    }
    const targetSession = session.fromPartition(record.partition)
    this.ensureSessionHardened(targetSession, record.partition, record.id)
    return targetSession
  }

  public getActiveSession(): Session {
    return this.getSessionForProfile(this.activeProfileId)
  }

  public getActiveSearchEngineUrl(): string {
    const active = this.getActiveProfile()
    return resolveSearchEngineUrl(active.searchEngineId)
  }

  public async createProfile(payload: CreateProfilePayload): Promise<ProfileActionResult> {
    if (this.profiles.length >= MAX_PROFILES) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_PROFILES} perfiles.`
      }
    }

    const trimmedName = payload.name.trim()
    if (trimmedName.length === 0) {
      return {
        ok: false,
        error: 'El nombre del perfil no puede estar vacío.'
      }
    }

    const duplicate = this.profiles.some(
      (profile) => profile.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (duplicate) {
      return {
        ok: false,
        error: 'Ya existe un perfil con ese nombre.'
      }
    }

    const id = this.generateUniqueProfileId()
    const partition = `persist:profile-${id}`
    const accentColor =
      payload.accentColor ?? PROFILE_ACCENT_COLORS[this.profiles.length % PROFILE_ACCENT_COLORS.length]

    const newRecord: ProfileRecord = {
      id,
      name: trimmedName,
      partition,
      accentColor,
      createdAt: Date.now()
    }

    const newConfig: ProfileConfig = {
      theme: payload.theme ?? DEFAULT_PROFILE_THEME,
      searchEngineId: payload.searchEngineId ?? DEFAULT_SEARCH_ENGINE_ID
    }

    this.profiles.push(newRecord)
    this.configs.set(newRecord.id, newConfig)

    await this.storage.saveProfiles(this.profiles)
    await this.storage.saveProfileConfig(newRecord.id, newConfig)

    // Endurecer la partición recién creada antes de que pueda cargar contenido
    this.getSessionForProfile(newRecord.id)

    return {
      ok: true,
      profile: this.toSummary(newRecord)
    }
  }

  public async updateProfile(payload: UpdateProfilePayload): Promise<ProfileActionResult> {
    const record = this.findProfileRecord(payload.profileId)
    if (!record) {
      return {
        ok: false,
        error: 'No se encontró el perfil que intentas actualizar.'
      }
    }

    let recordChanged = false
    let configChanged = false

    if (payload.name !== undefined) {
      const trimmedName = payload.name.trim()
      if (trimmedName.length === 0) {
        return {
          ok: false,
          error: 'El nombre del perfil no puede estar vacío.'
        }
      }

      const duplicate = this.profiles.some(
        (profile) =>
          profile.id !== record.id &&
          profile.name.trim().toLowerCase() === trimmedName.toLowerCase()
      )
      if (duplicate) {
        return {
          ok: false,
          error: 'Ya existe otro perfil con ese nombre.'
        }
      }

      if (record.name !== trimmedName) {
        record.name = trimmedName
        recordChanged = true
      }
    }

    if (payload.accentColor !== undefined && record.accentColor !== payload.accentColor) {
      record.accentColor = payload.accentColor
      recordChanged = true
    }

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = { ...currentConfig }

    if (payload.theme !== undefined && nextConfig.theme !== payload.theme) {
      nextConfig.theme = payload.theme
      configChanged = true
    }

    if (
      payload.searchEngineId !== undefined &&
      nextConfig.searchEngineId !== payload.searchEngineId
    ) {
      nextConfig.searchEngineId = payload.searchEngineId
      configChanged = true
    }

    if (recordChanged) {
      await this.storage.saveProfiles(this.profiles)
    }

    if (configChanged) {
      this.configs.set(record.id, nextConfig)
      await this.storage.saveProfileConfig(record.id, nextConfig)
    }

    return {
      ok: true,
      profile: this.toSummary(record)
    }
  }

  public async setActiveProfileTheme(theme: ThemeMode): Promise<ProfileSummary> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) {
      return this.getActiveProfile()
    }

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    if (currentConfig.theme !== theme) {
      const nextConfig: ProfileConfig = {
        ...currentConfig,
        theme
      }
      this.configs.set(record.id, nextConfig)
      await this.storage.saveProfileConfig(record.id, nextConfig)
    }

    return this.toSummary(record)
  }

  public getActiveAutoSuspendMinutes(): number {
    const config = this.configs.get(this.activeProfileId)
    return config?.autoSuspendMinutes ?? DEFAULT_AUTO_SUSPEND_MINUTES
  }

  public async setActiveAutoSuspendMinutes(minutes: number): Promise<void> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) return
    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    if (currentConfig.autoSuspendMinutes === minutes) return
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      autoSuspendMinutes: minutes
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
  }

  public getActiveSidePanelConfig(): { url: string; width: number } {
    const config = this.configs.get(this.activeProfileId)
    const width = config?.sidePanelWidth ?? SIDE_PANEL_DEFAULT_WIDTH
    return {
      url: config?.sidePanelUrl || DEFAULT_SIDE_PANEL_URL,
      width: Math.max(SIDE_PANEL_MIN_WIDTH, Math.min(SIDE_PANEL_MAX_WIDTH, Math.round(width)))
    }
  }

  public async updateActiveSidePanelConfig(patch: {
    url?: string
    width?: number
  }): Promise<void> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) return
    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      ...(patch.url !== undefined ? { sidePanelUrl: patch.url } : {}),
      ...(patch.width !== undefined
        ? {
            sidePanelWidth: Math.max(
              SIDE_PANEL_MIN_WIDTH,
              Math.min(SIDE_PANEL_MAX_WIDTH, Math.round(patch.width))
            )
          }
        : {})
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
  }

  public getActiveQuickLinks(): QuickLinkItem[] {
    const config = this.configs.get(this.activeProfileId)
    if (!config?.quickLinks) {
      return DEFAULT_QUICK_LINKS.map((item) => ({ ...item }))
    }
    return config.quickLinks
      .filter((item) => isAllowedRemoteUrl(item.url))
      .map((item) => ({
        ...item,
        favicon: item.favicon && isAllowedRemoteUrl(item.favicon) ? item.favicon : null
      }))
  }

  public async setActiveQuickLinks(rawLinks: QuickLinkItem[]): Promise<void> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) return

    const sanitized: QuickLinkItem[] = []
    for (const item of rawLinks) {
      const trimmedUrl = item.url.trim()
      const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmedUrl)
      const candidateUrl = hasScheme ? trimmedUrl : `https://${trimmedUrl}`
      if (!isAllowedRemoteUrl(candidateUrl)) {
        continue
      }
      let normalizedUrl = candidateUrl
      let originFavicon: string | null = null
      try {
        const parsed = new URL(candidateUrl)
        normalizedUrl = parsed.toString()
        const autoFav = `${parsed.origin}/favicon.ico`
        originFavicon = isAllowedRemoteUrl(autoFav) ? autoFav : null
      } catch {
        continue
      }

      const safeFavicon =
        item.favicon && isAllowedRemoteUrl(item.favicon) ? item.favicon : originFavicon

      sanitized.push({
        id: item.id,
        name: item.name.trim(),
        description: item.description.trim(),
        url: normalizedUrl,
        color: item.color,
        favicon: safeFavicon
      })
    }

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      quickLinks: sanitized
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
  }

  public getFavoritesForProfile(profileId: string): FavoriteShortcut[] {
    const config = this.configs.get(profileId)
    if (!config?.favorites) {
      return []
    }
    return config.favorites
      .filter((item) => isAllowedRemoteUrl(item.url))
      .map((item) => ({
        ...item,
        favicon: item.favicon && isAllowedRemoteUrl(item.favicon) ? item.favicon : null
      }))
  }

  public getActiveFavorites(): FavoriteShortcut[] {
    return this.getFavoritesForProfile(this.activeProfileId)
  }

  public async setFavoritesForProfile(
    profileId: string,
    rawFavorites: FavoriteShortcut[]
  ): Promise<void> {
    const record = this.findProfileRecord(profileId)
    if (!record) return

    const sanitized: FavoriteShortcut[] = []
    const seenKeys = new Set<string>()
    for (const item of rawFavorites) {
      if (sanitized.length >= MAX_FAVORITE_SHORTCUTS_TOTAL) break
      const normalized = normalizeFavoriteUrl(item.url)
      if (!normalized) continue
      const wsId = item.workspaceId ?? DEFAULT_WORKSPACE_ID
      const key = `${wsId}::${normalized.toLowerCase()}`
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      sanitized.push({
        id: item.id,
        title: item.title.trim().slice(0, 60) || normalized,
        url: normalized,
        favicon: resolveFavoriteFavicon(normalized, item.favicon),
        workspaceId: wsId,
        ...(item.color ? { color: item.color } : {})
      })
    }

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      favorites: sanitized
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
  }

  public async removeFavoritesForWorkspace(profileId: string, workspaceId: string): Promise<void> {
    const record = this.findProfileRecord(profileId)
    if (!record) return
    const current = this.getFavoritesForProfile(record.id)
    const remaining = current.filter(
      (fav) => (fav.workspaceId ?? DEFAULT_WORKSPACE_ID) !== workspaceId
    )
    if (remaining.length === current.length) return
    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      favorites: remaining
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
  }

  public async addActiveFavorite(
    payload: AddFavoritePayload,
    fallbackWorkspaceId: string = DEFAULT_WORKSPACE_ID
  ): Promise<FavoriteActionResult> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) {
      return { ok: false, error: 'No se encontró el perfil activo.' }
    }

    const targetWorkspaceId = payload.workspaceId ?? fallbackWorkspaceId
    const current = this.getFavoritesForProfile(record.id)
    const workspaceCurrent = filterFavoritesForWorkspace(current, targetWorkspaceId)
    if (workspaceCurrent.length >= MAX_FAVORITE_SHORTCUTS) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_FAVORITE_SHORTCUTS} favoritos en este espacio.`
      }
    }

    const normalizedUrl = normalizeFavoriteUrl(payload.url)
    if (!normalizedUrl) {
      return { ok: false, error: 'Solo se permiten direcciones válidas http:// o https://.' }
    }

    const cleanTitle = payload.title.trim().slice(0, 60)
    if (!cleanTitle) {
      return { ok: false, error: 'Escribe un nombre para el favorito.' }
    }

    if (workspaceCurrent.some((item) => item.url.toLowerCase() === normalizedUrl.toLowerCase())) {
      return { ok: false, error: 'Esta página ya está en los Favoritos de este espacio.' }
    }

    const favorite: FavoriteShortcut = {
      id: `fav-${randomUUID().slice(0, 8)}`,
      title: cleanTitle,
      url: normalizedUrl,
      favicon: resolveFavoriteFavicon(normalizedUrl, payload.favicon),
      workspaceId: targetWorkspaceId,
      ...(payload.color ? { color: payload.color } : {})
    }

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      favorites: [...current, favorite]
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
    return { ok: true, favorite: { ...favorite } }
  }

  public async updateActiveFavorite(payload: UpdateFavoritePayload): Promise<FavoriteActionResult> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) {
      return { ok: false, error: 'No se encontró el perfil activo.' }
    }

    const current = this.getFavoritesForProfile(record.id)
    const idx = current.findIndex((item) => item.id === payload.favoriteId)
    if (idx === -1) {
      return { ok: false, error: 'No se encontró el favorito especificado.' }
    }

    const existing = current[idx]
    const existingWsId = existing.workspaceId ?? DEFAULT_WORKSPACE_ID
    let nextTitle = existing.title
    if (payload.title !== undefined) {
      const trimmed = payload.title.trim().slice(0, 60)
      if (!trimmed) {
        return { ok: false, error: 'El nombre del favorito no puede estar vacío.' }
      }
      nextTitle = trimmed
    }

    let nextUrl = existing.url
    let nextFavicon = existing.favicon
    if (payload.url !== undefined) {
      const normalized = normalizeFavoriteUrl(payload.url)
      if (!normalized) {
        return { ok: false, error: 'Solo se permiten direcciones válidas http:// o https://.' }
      }
      if (
        current.some(
          (item) =>
            item.id !== existing.id &&
            (item.workspaceId ?? DEFAULT_WORKSPACE_ID) === existingWsId &&
            item.url.toLowerCase() === normalized.toLowerCase()
        )
      ) {
        return { ok: false, error: 'Ya existe otro favorito con esa dirección en este espacio.' }
      }
      nextUrl = normalized
      if (nextUrl !== existing.url && payload.favicon === undefined) {
        nextFavicon = resolveFavoriteFavicon(nextUrl, null)
      }
    }

    if (payload.favicon !== undefined) {
      nextFavicon = resolveFavoriteFavicon(nextUrl, payload.favicon)
    }

    const updated: FavoriteShortcut = {
      ...existing,
      title: nextTitle,
      url: nextUrl,
      favicon: nextFavicon,
      ...(payload.color !== undefined ? { color: payload.color } : {})
    }

    const nextList = [...current]
    nextList[idx] = updated

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      favorites: nextList
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
    return { ok: true, favorite: { ...updated } }
  }

  public async removeActiveFavorite(favoriteId: string): Promise<FavoriteActionResult> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) {
      return { ok: false, error: 'No se encontró el perfil activo.' }
    }

    const current = this.getFavoritesForProfile(record.id)
    const target = current.find((item) => item.id === favoriteId)
    if (!target) {
      return { ok: false, error: 'No se encontró el favorito especificado.' }
    }

    const nextList = current.filter((item) => item.id !== favoriteId)
    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      favorites: nextList
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
    return { ok: true, favorite: { ...target } }
  }

  public async reorderActiveFavorite(payload: ReorderFavoritePayload): Promise<FavoriteActionResult> {
    const record = this.findProfileRecord(this.activeProfileId)
    if (!record) {
      return { ok: false, error: 'No se encontró el perfil activo.' }
    }

    const current = this.getFavoritesForProfile(record.id)
    const dragged = current.find((item) => item.id === payload.draggedFavoriteId)
    if (!dragged) {
      return { ok: false, error: 'No se encontró el favorito a mover.' }
    }

    const reordered = reorderFavoriteList(
      current,
      payload.draggedFavoriteId,
      payload.targetFavoriteId,
      payload.position
    )

    const currentConfig = this.configs.get(record.id) ?? createDefaultProfileConfig()
    const nextConfig: ProfileConfig = {
      ...currentConfig,
      favorites: reordered
    }
    this.configs.set(record.id, nextConfig)
    await this.storage.saveProfileConfig(record.id, nextConfig)
    return { ok: true, favorite: { ...dragged } }
  }

  /**
   * Vuelca almacenamiento local y preserva las cookies de sesión de los sitios fijados
   * en Favoritos (y pestañas fijadas) antes de cerrar el navegador para que el correo y
   * aplicaciones diarias no pierdan la sesión iniciada entre reinicios.
   */
  public async flushSessionsForQuit(
    loadedProfileIds: readonly string[],
    getPinnedUrlsForProfile?: (profileId: string) => string[]
  ): Promise<void> {
    const ids = new Set<string>([this.activeProfileId, ...loadedProfileIds])
    for (const profileId of ids) {
      const record = this.findProfileRecord(profileId)
      if (!record) continue
      try {
        const targetSession = session.fromPartition(record.partition)
        const favoriteUrls = this.getFavoritesForProfile(profileId).map((f) => f.url)
        const pinnedUrls = getPinnedUrlsForProfile ? getPinnedUrlsForProfile(profileId) : []
        await persistSessionForCleanShutdown(targetSession, [...favoriteUrls, ...pinnedUrls])
      } catch {
        // Nunca impedir el cierre del navegador por un error transitorio de sesión
      }
    }
  }

  public async getActiveCacheSize(): Promise<number> {
    try {
      const activeSession = this.getActiveSession()
      return await activeSession.getCacheSize()
    } catch {
      return 0
    }
  }

  public async clearActiveBrowsingData(
    payload: ClearBrowsingDataPayload
  ): Promise<{ clearedCacheBytes: number }> {
    const activeSession = this.getActiveSession()
    let clearedCacheBytes = 0

    if (payload.cache) {
      try {
        clearedCacheBytes = await activeSession.getCacheSize()
      } catch {
        clearedCacheBytes = 0
      }
      await activeSession.clearCache()
    }

    const storages: Array<
      | 'cookies'
      | 'filesystem'
      | 'indexdb'
      | 'localstorage'
      | 'shadercache'
      | 'serviceworkers'
      | 'cachestorage'
    > = []

    if (payload.cookies) {
      storages.push('cookies')
    }
    if (payload.siteStorage) {
      storages.push(
        'localstorage',
        'indexdb',
        'serviceworkers',
        'cachestorage',
        'shadercache',
        'filesystem'
      )
    }

    if (storages.length > 0) {
      await activeSession.clearStorageData({ storages })
    }

    return { clearedCacheBytes }
  }

  public async switchProfile(profileId: string): Promise<ProfileActionResult> {
    const record = this.findProfileRecord(profileId)
    if (!record) {
      return {
        ok: false,
        error: 'No se encontró el perfil seleccionado.'
      }
    }

    this.activeProfileId = record.id
    this.getSessionForProfile(record.id)

    return {
      ok: true,
      profile: this.toSummary(record)
    }
  }

  public canDeleteProfile(profileId: string): { ok: boolean; error?: string } {
    const exists = this.profiles.some((profile) => profile.id === profileId)
    if (!exists) {
      return {
        ok: false,
        error: 'No se encontró el perfil que intentas eliminar.'
      }
    }

    if (this.profiles.length <= 1) {
      return {
        ok: false,
        error: 'No puedes eliminar el último perfil activo.'
      }
    }

    return { ok: true }
  }

  public async deleteProfile(profileId: string): Promise<DeleteProfileResult> {
    const validation = this.canDeleteProfile(profileId)
    if (!validation.ok) {
      return validation
    }

    const index = this.profiles.findIndex((profile) => profile.id === profileId)
    const targetRecord = this.profiles[index]

    // Limpiar almacenamiento y caché de la partición aislada de Chromium
    const targetSession = session.fromPartition(targetRecord.partition)
    await targetSession.clearStorageData()
    await targetSession.clearCache()

    this.profiles.splice(index, 1)
    this.configs.delete(targetRecord.id)
    this.hardenedPartitions.delete(targetRecord.partition)

    await this.storage.saveProfiles(this.profiles)
    await this.storage.deleteProfileData(targetRecord.id)

    if (this.activeProfileId === targetRecord.id) {
      this.activeProfileId = this.profiles[0].id
      this.getSessionForProfile(this.activeProfileId)
      return {
        ok: true,
        nextActiveProfileId: this.activeProfileId
      }
    }

    return { ok: true }
  }

  private ensureSessionHardened(
    targetSession: Session,
    partition: string,
    profileId: string
  ): void {
    if (this.hardenedPartitions.has(partition)) {
      return
    }
    this.hardenedPartitions.add(partition)

    // Normalizar el User-Agent eliminando tokens "Electron/...", "nexo-browser/...", "Nexo/..."
    // y aplicando reducción estándar de versión Chromium para compatibilidad con Google Sign-In / OAuth.
    const cleanUserAgent = sanitizeBrowserUserAgent(targetSession.getUserAgent(), [app.getName()])
    if (cleanUserAgent.length > 0) {
      targetSession.setUserAgent(cleanUserAgent)
    }

    const permissionService = this.integrations?.permissionService
    const downloadService = this.integrations?.downloadService

    // Política deny-by-default conectada a PermissionService cuando está disponible
    targetSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      const origin = details?.requestingUrl || webContents?.getURL() || ''
      if (permissionService) {
        permissionService.handlePermissionRequest(profileId, permission, origin, callback)
        return
      }
      const allowed = permission === 'fullscreen' && isAllowedPermissionOrigin(origin)
      callback(allowed)
    })

    // Política deny-by-default para comprobaciones síncronas de permisos
    targetSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => {
      const origin = requestingOrigin || details?.securityOrigin || ''
      if (permissionService) {
        return permissionService.checkPermission(profileId, permission, origin)
      }
      return permission === 'fullscreen' && isAllowedPermissionOrigin(origin)
    })

    // Enganchar gestión controlada de descargas para esta partición de perfil
    if (downloadService) {
      downloadService.attachToSession(profileId, targetSession)
    }
  }

  private generateUniqueProfileId(): string {
    let candidate = `prof-${randomUUID().slice(0, 8)}`
    while (this.profiles.some((profile) => profile.id === candidate)) {
      candidate = `prof-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }

  private findProfileRecord(profileId: string): ProfileRecord | undefined {
    return this.profiles.find((profile) => profile.id === profileId)
  }

  private toSummary(
    record: ProfileRecord,
    getTabCount?: (profileId: string) => number
  ): ProfileSummary {
    const config = this.configs.get(record.id) ?? createDefaultProfileConfig()
    return {
      ...record,
      theme: config.theme,
      searchEngineId: config.searchEngineId,
      tabCount: getTabCount ? getTabCount(record.id) : 0
    }
  }
}
