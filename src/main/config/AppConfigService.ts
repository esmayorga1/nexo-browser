import {
  DEFAULT_PROFILE_ID,
  DEFAULT_SEARCH_ENGINE_URL,
  SEARCH_ENGINES,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH
} from '@shared/constants'
import type { SearchEngineId } from '@shared/types'
import type { AppStateStoragePort, PersistedAppState } from '../persistence/StoragePort'

export interface AppConfig {
  activeProfileId: string
  isSidebarOpen: boolean
  sidebarWidth: number
}

/**
 * Resuelve la URL base de búsqueda a partir del identificador del motor configurado.
 */
export function resolveSearchEngineUrl(searchEngineId: SearchEngineId): string {
  return SEARCH_ENGINES[searchEngineId]?.searchUrl ?? DEFAULT_SEARCH_ENGINE_URL
}

/**
 * Gestiona la configuración global de la aplicación (perfil activo y barra lateral),
 * sincronizada con almacenamiento persistente mediante AppStateStoragePort.
 */
export class AppConfigService {
  private activeProfileId: string = DEFAULT_PROFILE_ID
  private isSidebarOpen: boolean = true
  private sidebarWidth: number = SIDEBAR_DEFAULT_WIDTH

  constructor(private readonly storage?: AppStateStoragePort) {}

  public async load(): Promise<void> {
    if (!this.storage) {
      return
    }
    const persisted = await this.storage.loadAppState()
    if (!persisted) {
      return
    }
    this.activeProfileId = persisted.activeProfileId
    this.isSidebarOpen = persisted.isSidebarOpen
    this.sidebarWidth = this.clampSidebarWidth(persisted.sidebarWidth)
  }

  public getConfig(): AppConfig {
    return {
      activeProfileId: this.activeProfileId,
      isSidebarOpen: this.isSidebarOpen,
      sidebarWidth: this.sidebarWidth
    }
  }

  public getActiveProfileId(): string {
    return this.activeProfileId
  }

  public async setActiveProfileId(profileId: string): Promise<void> {
    this.activeProfileId = profileId
    await this.persist()
  }

  public getIsSidebarOpen(): boolean {
    return this.isSidebarOpen
  }

  public async setIsSidebarOpen(isOpen: boolean): Promise<void> {
    this.isSidebarOpen = isOpen
    await this.persist()
  }

  public async toggleSidebar(): Promise<boolean> {
    this.isSidebarOpen = !this.isSidebarOpen
    await this.persist()
    return this.isSidebarOpen
  }

  public getSidebarWidth(): number {
    return this.sidebarWidth
  }

  public async setSidebarWidth(width: number): Promise<void> {
    this.sidebarWidth = this.clampSidebarWidth(width)
    await this.persist()
  }

  public async setSidebar(isOpen: boolean, width: number): Promise<void> {
    this.isSidebarOpen = isOpen
    this.sidebarWidth = this.clampSidebarWidth(width)
    await this.persist()
  }

  public resolveSearchEngineUrl(searchEngineId: SearchEngineId): string {
    return resolveSearchEngineUrl(searchEngineId)
  }

  private clampSidebarWidth(width: number): number {
    const rounded = Math.round(width)
    return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, rounded))
  }

  private async persist(): Promise<void> {
    if (!this.storage) {
      return
    }
    const state: PersistedAppState = {
      activeProfileId: this.activeProfileId,
      isSidebarOpen: this.isSidebarOpen,
      sidebarWidth: this.sidebarWidth
    }
    await this.storage.saveAppState(state)
  }
}
