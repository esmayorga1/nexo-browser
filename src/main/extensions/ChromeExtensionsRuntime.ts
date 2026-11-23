import {
  BrowserWindow,
  type BaseWindow,
  type ContextMenuParams,
  type MenuItem,
  type Session,
  type WebContents
} from 'electron'
import { ElectronChromeExtensions } from 'electron-chrome-extensions'
import { isAllowedRemoteUrl } from '@shared/url'

export interface ChromeExtensionsRuntimeCallbacks {
  getMainWindow: () => BrowserWindow | null
  createTabForExtension: (
    profileId: string,
    options: { url?: string; active?: boolean }
  ) => { webContents: WebContents; window: BaseWindow } | null
  selectTabByWebContents: (profileId: string, webContents: WebContents) => void
  removeTabByWebContents: (profileId: string, webContents: WebContents) => void
  isAllowedExtensionUrl: (profileId: string, rawUrl: string) => boolean
}

/**
 * Integra electron-chrome-extensions de forma aislada por perfil (una instancia por Session),
 * habilitando chrome.tabs, chrome.windows, chrome.action, chrome.contextMenus, chrome.cookies,
 * chrome.notifications, chrome.storage y chrome.webNavigation para extensiones MV3 como Bitwarden.
 */
export class ChromeExtensionsRuntime {
  private readonly instancesByProfile = new Map<string, ElectronChromeExtensions>()
  private readonly auxWindowsByProfile = new Map<string, Set<BrowserWindow>>()

  constructor(private readonly callbacks: ChromeExtensionsRuntimeCallbacks) {}

  /**
   * Garantiza que la instancia de ElectronChromeExtensions y sus preloads (frame + service-worker)
   * estén registrados en la sesión del perfil ANTES de llamar a session.extensions.loadExtension().
   */
  public ensureInitialized(profileId: string, targetSession: Session): ElectronChromeExtensions {
    const existing = this.instancesByProfile.get(profileId)
    if (existing) {
      return existing
    }

    const instance = new ElectronChromeExtensions({
      session: targetSession,
      createTab: async (details) => {
        const created = this.callbacks.createTabForExtension(profileId, {
          url: details.url,
          active: details.active !== false
        })
        if (!created) {
          throw new Error('No se pudo crear la pestaña solicitada por la extensión.')
        }
        return [created.webContents, created.window]
      },
      selectTab: (tab) => {
        this.callbacks.selectTabByWebContents(profileId, tab)
      },
      removeTab: (tab) => {
        this.callbacks.removeTabByWebContents(profileId, tab)
      },
      createWindow: async (details) => {
        return this.createExtensionAuxWindow(profileId, targetSession, details)
      },
      removeWindow: (window) => {
        const mainWin = this.callbacks.getMainWindow()
        if (mainWin && window === mainWin) {
          return
        }
        if (!window.isDestroyed()) {
          window.close()
        }
      },
      requestPermissions: async () => {
        // Las extensiones instaladas explícitamente por el usuario en su perfil
        // pueden operar con sus permisos declarados.
        return true
      }
    })

    this.instancesByProfile.set(profileId, instance)
    return instance
  }

  public addTab(profileId: string, webContents: WebContents, window: BaseWindow): void {
    const instance = this.instancesByProfile.get(profileId)
    if (!instance || webContents.isDestroyed() || window.isDestroyed()) {
      return
    }
    try {
      instance.addTab(webContents, window)
    } catch {
      // Ignorar si la pestaña ya estaba registrada o fue destruida
    }
  }

  public selectTab(profileId: string, webContents: WebContents): void {
    const instance = this.instancesByProfile.get(profileId)
    if (!instance || webContents.isDestroyed()) {
      return
    }
    try {
      instance.selectTab(webContents)
    } catch {
      // Ignorar si la pestaña aún no estaba registrada
    }
  }

  public removeTab(profileId: string, webContents: WebContents): void {
    const instance = this.instancesByProfile.get(profileId)
    if (!instance) {
      return
    }
    try {
      instance.removeTab(webContents)
    } catch {
      // Ignorar si ya fue removida
    }
  }

  public getContextMenuItems(
    profileId: string,
    webContents: WebContents,
    params: ContextMenuParams
  ): MenuItem[] {
    const instance = this.instancesByProfile.get(profileId)
    if (!instance || webContents.isDestroyed()) {
      return []
    }
    try {
      return instance.getContextMenuItems(webContents, params)
    } catch {
      return []
    }
  }

  /**
   * Dispara chrome.action.onClicked / chrome.browserAction.onClicked hacia la extensión
   * para extensiones sin popup (por ejemplo Notion Web Clipper o selectores de color).
   */
  public dispatchActionClick(
    profileId: string,
    runtimeId: string,
    activeWebContents: WebContents | null
  ): boolean {
    const instance = this.instancesByProfile.get(profileId) as unknown as
      | {
          ctx?: {
            store?: {
              tabDetailsCache?: Map<number, unknown>
              getActiveTabOfCurrentWindow?: () => WebContents | undefined
            }
            router?: {
              sendEvent?: (extensionId: string, eventName: string, ...args: unknown[]) => void
            }
          }
        }
      | undefined

    if (!instance?.ctx?.router?.sendEvent) {
      return false
    }

    const targetTab =
      activeWebContents && !activeWebContents.isDestroyed()
        ? activeWebContents
        : instance.ctx.store?.getActiveTabOfCurrentWindow?.()

    if (!targetTab || targetTab.isDestroyed()) {
      return false
    }

    const tabDetails = instance.ctx.store?.tabDetailsCache?.get(targetTab.id) ?? {
      id: targetTab.id,
      url: targetTab.getURL(),
      title: targetTab.getTitle(),
      active: true
    }

    try {
      instance.ctx.router.sendEvent(runtimeId, 'browserAction.onClicked', tabDetails)
      return true
    } catch {
      return false
    }
  }

  public cleanupProfile(profileId: string): void {
    const auxWindows = this.auxWindowsByProfile.get(profileId)
    if (auxWindows) {
      for (const win of auxWindows) {
        if (!win.isDestroyed()) {
          win.close()
        }
      }
      auxWindows.clear()
      this.auxWindowsByProfile.delete(profileId)
    }
    this.instancesByProfile.delete(profileId)
  }

  public destroyAll(): void {
    for (const profileId of Array.from(this.auxWindowsByProfile.keys())) {
      this.cleanupProfile(profileId)
    }
    this.instancesByProfile.clear()
  }

  private createExtensionAuxWindow(
    profileId: string,
    targetSession: Session,
    details: { url?: string | string[]; width?: number; height?: number }
  ): BrowserWindow {
    const rawUrl = Array.isArray(details.url) ? details.url[0] : details.url
    const isSafeUrl =
      typeof rawUrl === 'string' &&
      (isAllowedRemoteUrl(rawUrl) || this.callbacks.isAllowedExtensionUrl(profileId, rawUrl))

    const width =
      typeof details.width === 'number' && Number.isFinite(details.width)
        ? Math.min(1400, Math.max(320, Math.round(details.width)))
        : 420
    const height =
      typeof details.height === 'number' && Number.isFinite(details.height)
        ? Math.min(1000, Math.max(420, Math.round(details.height)))
        : 640

    const auxWin = new BrowserWindow({
      width,
      height,
      minWidth: 320,
      minHeight: 400,
      autoHideMenuBar: true,
      show: process.env.NEXO_SMOKE_TEST !== '1',
      webPreferences: {
        session: targetSession,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false
      }
    })

    auxWin.webContents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })

    auxWin.webContents.setWindowOpenHandler(({ url }) => {
      if (isAllowedRemoteUrl(url) || this.callbacks.isAllowedExtensionUrl(profileId, url)) {
        this.callbacks.createTabForExtension(profileId, { url, active: true })
      }
      return { action: 'deny' }
    })

    let bucket = this.auxWindowsByProfile.get(profileId)
    if (!bucket) {
      bucket = new Set<BrowserWindow>()
      this.auxWindowsByProfile.set(profileId, bucket)
    }
    bucket.add(auxWin)

    const instance = this.instancesByProfile.get(profileId)
    if (instance) {
      try {
        instance.addTab(auxWin.webContents, auxWin)
      } catch {
        // Ignorar si no aplica
      }
    }

    auxWin.on('closed', () => {
      bucket?.delete(auxWin)
    })

    if (isSafeUrl && rawUrl) {
      void auxWin.loadURL(rawUrl)
    }

    return auxWin
  }
}
