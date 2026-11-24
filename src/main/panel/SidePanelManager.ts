import { Menu, WebContentsView } from 'electron'
import {
  DEFAULT_SIDE_PANEL_URL,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH
} from '@shared/constants'
import type { NavigationResult, SidePanelState, ViewportBounds } from '@shared/types'
import { isAllowedRemoteUrl, resolveOmniboxInput } from '@shared/url'
import { clampViewportBounds } from '@shared/validation'
import {
  attachBrowserShortcuts,
  attachNavigationGuards,
  type BrowserShortcutCallbacks
} from '../navigation/NavigationPolicy'
import type { ProfileSessionService } from '../profiles/ProfileSessionService'
import type { MainWindowManager } from '../window/MainWindowManager'

export interface SidePanelDependencies {
  windowManager: MainWindowManager
  profileService: ProfileSessionService
  shortcutCallbacks: BrowserShortcutCallbacks
  onOpenInNewTab: (url: string) => void
  onStateChanged: () => void
}

interface ManagedSidePanel {
  profileId: string
  view: WebContentsView
  isAttached: boolean
  url: string
  title: string
  isLoading: boolean
  canGoBack: boolean
}

/**
 * Gestiona un panel lateral derecho acoplado en pantalla dividida con un WebContentsView real
 * aislado por perfil (útil para tener Gemini, ChatGPT, Claude, Notion o documentación junto a la pestaña activa).
 */
export class SidePanelManager {
  private readonly panelsByProfile = new Map<string, ManagedSidePanel>()
  private isOpen = false
  private isOverlayVisible = false
  private isSwitcherOverlayVisible = false
  private lastBounds: ViewportBounds | null = null

  constructor(private readonly deps: SidePanelDependencies) {}

  public getState(): SidePanelState {
    const profileId = this.deps.profileService.getActiveProfile().id
    const config = this.deps.profileService.getActiveSidePanelConfig()
    const panel = this.panelsByProfile.get(profileId)
    return {
      isOpen: this.isOpen,
      url: panel?.url ?? config.url,
      title: panel?.title || 'Panel lateral',
      isLoading: panel?.isLoading ?? false,
      canGoBack: panel?.canGoBack ?? false,
      width: config.width
    }
  }

  public getActiveView(): WebContentsView | null {
    if (!this.isOpen) {
      return null
    }
    const profileId = this.deps.profileService.getActiveProfile().id
    const panel = this.panelsByProfile.get(profileId)
    if (!panel || !this.isViewAlive(panel.view)) {
      return null
    }
    return panel.view
  }

  public toggle(forceOpen?: boolean): void {
    const nextOpen = forceOpen !== undefined ? forceOpen : !this.isOpen
    if (this.isOpen === nextOpen) {
      return
    }
    this.isOpen = nextOpen
    if (this.isOpen) {
      this.ensureActiveProfilePanel()
    }
    this.syncAttachment()
    this.deps.onStateChanged()
  }

  public async navigate(rawInput: string): Promise<NavigationResult> {
    const resolution = resolveOmniboxInput(
      rawInput,
      this.deps.profileService.getActiveSearchEngineUrl()
    )
    if (!resolution.ok) {
      return { ok: false, error: resolution.reason }
    }
    if (!isAllowedRemoteUrl(resolution.url)) {
      return { ok: false, error: 'Solo se permiten direcciones http:// o https:// en el panel lateral.' }
    }

    if (!this.isOpen) {
      this.isOpen = true
    }

    const panel = this.ensureActiveProfilePanel(resolution.url)
    panel.url = resolution.url
    panel.isLoading = true
    void this.deps.profileService.updateActiveSidePanelConfig({ url: resolution.url })
    this.syncAttachment()
    this.deps.onStateChanged()

    if (this.isViewAlive(panel.view)) {
      try {
        await panel.view.webContents.loadURL(resolution.url)
      } catch {
        // Los errores de carga se reflejan vía did-fail-load / did-stop-loading
      }
    }

    return { ok: true, normalizedUrl: resolution.url }
  }

  public async setWidth(width: number): Promise<void> {
    const clamped = Math.max(
      SIDE_PANEL_MIN_WIDTH,
      Math.min(SIDE_PANEL_MAX_WIDTH, Math.round(width))
    )
    await this.deps.profileService.updateActiveSidePanelConfig({ width: clamped })
    this.deps.onStateChanged()
  }

  public setBounds(bounds: ViewportBounds): void {
    this.lastBounds = bounds
    this.reapplyBounds()
  }

  public reapplyBounds(): void {
    if (!this.isOpen || this.isOverlayVisible || this.isSwitcherOverlayVisible) {
      return
    }
    const profileId = this.deps.profileService.getActiveProfile().id
    const panel = this.panelsByProfile.get(profileId)
    if (!panel || !panel.isAttached || !this.isViewAlive(panel.view) || !this.lastBounds) {
      return
    }
    const { width: contentW, height: contentH } = this.deps.windowManager.getContentSize()
    if (contentW <= 0 || contentH <= 0) {
      return
    }
    const safeBounds = clampViewportBounds(this.lastBounds, contentW, contentH)
    panel.view.setBounds(safeBounds)
  }

  public goBack(): void {
    const view = this.getActiveView()
    if (view && view.webContents.navigationHistory.canGoBack()) {
      view.webContents.navigationHistory.goBack()
    }
  }

  public reload(): void {
    const view = this.getActiveView()
    if (view) {
      view.webContents.reload()
    }
  }

  public openCurrentInTab(): void {
    const state = this.getState()
    if (isAllowedRemoteUrl(state.url)) {
      this.deps.onOpenInNewTab(state.url)
    }
  }

  public setOverlayVisible(visible: boolean): void {
    if (this.isOverlayVisible === visible) return
    this.isOverlayVisible = visible
    this.syncAttachment()
  }

  public setSwitcherOverlayVisible(visible: boolean): void {
    if (this.isSwitcherOverlayVisible === visible) return
    this.isSwitcherOverlayVisible = visible
    this.syncAttachment()
  }

  public handleProfileSwitched(): void {
    if (this.isOpen) {
      this.ensureActiveProfilePanel()
    }
    this.syncAttachment()
    this.deps.onStateChanged()
  }

  public destroyProfilePanel(profileId: string): void {
    const panel = this.panelsByProfile.get(profileId)
    if (!panel) return
    this.panelsByProfile.delete(profileId)
    this.detachPanel(panel)
    if (this.isViewAlive(panel.view)) {
      panel.view.webContents.close()
    }
  }

  public destroyAll(): void {
    for (const panel of this.panelsByProfile.values()) {
      this.detachPanel(panel)
      if (this.isViewAlive(panel.view)) {
        panel.view.webContents.close()
      }
    }
    this.panelsByProfile.clear()
    this.isOpen = false
  }

  private ensureActiveProfilePanel(initialUrlOverride?: string): ManagedSidePanel {
    const profile = this.deps.profileService.getActiveProfile()
    const existing = this.panelsByProfile.get(profile.id)
    if (existing && this.isViewAlive(existing.view)) {
      return existing
    }

    const config = this.deps.profileService.getActiveSidePanelConfig()
    const targetUrl =
      initialUrlOverride && isAllowedRemoteUrl(initialUrlOverride)
        ? initialUrlOverride
        : isAllowedRemoteUrl(config.url)
          ? config.url
          : DEFAULT_SIDE_PANEL_URL

    const profileSession = this.deps.profileService.getSessionForProfile(profile.id)
    const view = new WebContentsView({
      webPreferences: {
        session: profileSession,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false
      }
    })

    const panel: ManagedSidePanel = {
      profileId: profile.id,
      view,
      isAttached: false,
      url: targetUrl,
      title: 'Panel lateral',
      isLoading: true,
      canGoBack: false
    }

    this.panelsByProfile.set(profile.id, panel)

    const { webContents } = view
    attachNavigationGuards(webContents, {
      partition: profile.partition,
      onOpenInNewTab: (externalUrl) => {
        this.deps.onOpenInNewTab(externalUrl)
      }
    })
    attachBrowserShortcuts(webContents, this.deps.shortcutCallbacks)

    webContents.on('context-menu', (_event, params) => {
      const mainWindow = this.deps.windowManager.getWindow()
      if (!mainWindow || mainWindow.isDestroyed()) return

      const menu = Menu.buildFromTemplate([
        {
          label: 'Atrás',
          enabled: webContents.navigationHistory.canGoBack(),
          click: () => webContents.navigationHistory.goBack()
        },
        {
          label: 'Recargar panel',
          click: () => webContents.reload()
        },
        {
          label: 'Abrir en pestaña principal',
          click: () => this.openCurrentInTab()
        },
        { type: 'separator' },
        ...(params.isEditable
          ? [
              { label: 'Cortar', role: 'cut' as const },
              { label: 'Copiar', role: 'copy' as const },
              { label: 'Pegar', role: 'paste' as const }
            ]
          : params.selectionText
            ? [{ label: 'Copiar', role: 'copy' as const }]
            : []),
        { type: 'separator' },
        {
          label: 'Inspeccionar',
          click: () => {
            if (webContents.isDestroyed()) return
            if (!webContents.isDevToolsOpened()) {
              webContents.openDevTools({ mode: 'detach', activate: true })
            }
            webContents.inspectElement(params.x, params.y)
          }
        }
      ])
      menu.popup({ window: mainWindow })
    })

    const syncHistory = (): void => {
      if (this.isViewAlive(panel.view)) {
        panel.canGoBack = panel.view.webContents.navigationHistory.canGoBack()
      }
    }

    webContents.on('did-start-loading', () => {
      panel.isLoading = true
      this.deps.onStateChanged()
    })

    webContents.on('did-stop-loading', () => {
      panel.isLoading = false
      syncHistory()
      this.deps.onStateChanged()
    })

    webContents.on('did-navigate', (_event, url) => {
      if (isAllowedRemoteUrl(url)) {
        panel.url = url
        void this.deps.profileService.updateActiveSidePanelConfig({ url })
      }
      syncHistory()
      this.deps.onStateChanged()
    })

    webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame && isAllowedRemoteUrl(url)) {
        panel.url = url
      }
      syncHistory()
      this.deps.onStateChanged()
    })

    webContents.on('page-title-updated', (_event, title) => {
      const cleaned = title.trim()
      if (cleaned) {
        panel.title = cleaned
        this.deps.onStateChanged()
      }
    })

    webContents.once('destroyed', () => {
      if (this.panelsByProfile.get(profile.id) === panel) {
        this.panelsByProfile.delete(profile.id)
      }
    })

    if (!initialUrlOverride) {
      void webContents.loadURL(targetUrl).catch(() => {
        // Ignorar errores transitorios de carga inicial
      })
    }

    return panel
  }

  private syncAttachment(): void {
    const mainWindow = this.deps.windowManager.getWindow()
    if (!mainWindow || mainWindow.isDestroyed()) {
      return
    }

    const activeProfileId = this.deps.profileService.getActiveProfile().id
    const shouldShow =
      this.isOpen && !this.isOverlayVisible && !this.isSwitcherOverlayVisible

    for (const panel of this.panelsByProfile.values()) {
      const isTarget = shouldShow && panel.profileId === activeProfileId && this.isViewAlive(panel.view)
      if (!isTarget && panel.isAttached) {
        this.detachPanel(panel)
      }
    }

    if (shouldShow) {
      const activePanel = this.panelsByProfile.get(activeProfileId)
      if (activePanel && this.isViewAlive(activePanel.view)) {
        if (!activePanel.isAttached) {
          mainWindow.contentView.addChildView(activePanel.view)
          activePanel.isAttached = true
        }
        this.reapplyBounds()
      }
    }
  }

  private detachPanel(panel: ManagedSidePanel): void {
    if (!panel.isAttached) return
    const mainWindow = this.deps.windowManager.getWindow()
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.contentView.removeChildView(panel.view)
      } catch {
        // Ignorar si ya fue removida
      }
    }
    panel.isAttached = false
  }

  private isViewAlive(view: WebContentsView | null | undefined): view is WebContentsView {
    try {
      return Boolean(view && view.webContents && !view.webContents.isDestroyed())
    } catch {
      return false
    }
  }
}
