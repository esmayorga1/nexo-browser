import { BrowserWindow, screen } from 'electron'
import type { ThemeMode, ViewportBounds } from '@shared/types'
import { isAllowedRemoteUrl } from '@shared/url'
import {
  attachNavigationGuards,
  parsePopupDimensions,
  shouldAllowPopupWindow
} from '../navigation/NavigationPolicy'
import { resolveAppIconPath } from '../window/appIcon'

const POPUP_WIDTH = 385
const POPUP_HEIGHT = 600
const SCREEN_MARGIN = 8
const ANCHOR_VERTICAL_GAP = 6
const BLUR_GRACE_MS = 350
const SHOW_FALLBACK_MS = 160

export interface OpenExtensionPopupOptions {
  parentWindow: BrowserWindow
  partition: string
  extensionId: string
  runtimeId: string
  popupPath: string
  anchorRect: ViewportBounds
  theme: ThemeMode
}

export interface OpenExtensionPopupOutcome {
  ok: boolean
  toggledClosed?: boolean
  error?: string
}

/**
 * Gestiona la ventana popup flotante de extensiones de Chromium.
 * Soporta comportamiento toggle al pulsar el mismo icono, posicionamiento acotado
 * a la pantalla activa y cierre automático al perder foco o pulsar Escape.
 */
export class ExtensionPopupManager {
  private popupWindow: BrowserWindow | null = null
  private openExtensionId: string | null = null
  private openedAt = 0

  constructor(private readonly onOpenExternalUrl?: (url: string) => void) {}

  public openPopup(options: OpenExtensionPopupOptions): OpenExtensionPopupOutcome {
    const { parentWindow, partition, extensionId, runtimeId, popupPath, anchorRect, theme } =
      options

    if (parentWindow.isDestroyed()) {
      return { ok: false, error: 'La ventana principal no está disponible.' }
    }

    // Comportamiento toggle: si se pulsa de nuevo el mismo icono, cerrar el popup
    if (
      this.popupWindow &&
      !this.popupWindow.isDestroyed() &&
      this.openExtensionId === extensionId
    ) {
      this.closePopup()
      return { ok: true, toggledClosed: true }
    }

    // Cerrar cualquier otro popup abierto previamente
    this.closePopup()

    const cleanPopupPath = popupPath.replace(/^[/\\]+/, '').replace(/\\/g, '/')
    const expectedOrigin = `chrome-extension://${runtimeId}`
    const popupUrl = `${expectedOrigin}/${cleanPopupPath}`

    try {
      const parsed = new URL(popupUrl)
      // En WHATWG URL, .origin es 'null' para esquemas no-especiales como chrome-extension://;
      // validar protocolo y hostname directamente.
      if (parsed.protocol !== 'chrome-extension:' || parsed.hostname !== runtimeId) {
        return { ok: false, error: 'La ruta del popup de la extensión no es válida.' }
      }
    } catch {
      return { ok: false, error: 'La URL del popup de la extensión no es válida.' }
    }

    const { x, y } = this.computePopupPosition(parentWindow, anchorRect)
    const appIconPath = resolveAppIconPath()

    const popup = new BrowserWindow({
      parent: parentWindow,
      width: POPUP_WIDTH,
      height: POPUP_HEIGHT,
      x,
      y,
      ...(appIconPath ? { icon: appIconPath } : {}),
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      backgroundColor: theme === 'dark' ? '#161922' : '#ffffff',
      webPreferences: {
        partition,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false
      }
    })

    this.popupWindow = popup
    this.openExtensionId = extensionId
    this.openedAt = Date.now()

    // Endurecimiento del popup de la extensión
    popup.webContents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })

    popup.webContents.setWindowOpenHandler((details) => {
      const { url } = details
      const isBlankBootstrap = url === '' || url === 'about:blank'
      const isSameExtension = url.startsWith(`${expectedOrigin}/`)
      if (!isAllowedRemoteUrl(url) && !isSameExtension && !isBlankBootstrap) {
        return { action: 'deny' }
      }

      if (shouldAllowPopupWindow(details)) {
        const { width, height } = parsePopupDimensions(details.features)
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width,
            height,
            minWidth: 360,
            minHeight: 420,
            ...(appIconPath ? { icon: appIconPath } : {}),
            autoHideMenuBar: true,
            show: process.env.NEXO_SMOKE_TEST !== '1',
            webPreferences: {
              partition,
              contextIsolation: true,
              nodeIntegration: false,
              nodeIntegrationInSubFrames: false,
              sandbox: true,
              webSecurity: true,
              allowRunningInsecureContent: false,
              webviewTag: false
            }
          }
        }
      }

      this.onOpenExternalUrl?.(url)
      this.closePopup()
      return { action: 'deny' }
    })

    popup.webContents.on('did-create-window', (childWindow) => {
      childWindow.setMenuBarVisibility(false)
      attachNavigationGuards(childWindow.webContents, {
        partition,
        onOpenInNewTab: (url) => this.onOpenExternalUrl?.(url),
        isAllowedExtensionUrl: (url) => url.startsWith(`${expectedOrigin}/`)
      })
    })

    popup.webContents.on('will-navigate', (event, targetUrl) => {
      try {
        const parsed = new URL(targetUrl)
        if (parsed.protocol === 'chrome-extension:' && parsed.hostname === runtimeId) {
          return
        }
      } catch {
        // URL inválida: bloquear abajo
      }
      event.preventDefault()
      if (isAllowedRemoteUrl(targetUrl)) {
        this.onOpenExternalUrl?.(targetUrl)
        this.closePopup()
      }
    })

    popup.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault()
        this.closePopup()
      }
    })

    popup.on('blur', () => {
      if (Date.now() - this.openedAt < BLUR_GRACE_MS) {
        return
      }
      this.closePopup()
    })

    let shown = false
    const revealPopup = (): void => {
      if (shown || process.env.NEXO_SMOKE_TEST === '1' || popup.isDestroyed()) {
        return
      }
      shown = true
      this.openedAt = Date.now()
      popup.show()
      popup.focus()
    }

    const fallbackShowTimer = setTimeout(revealPopup, SHOW_FALLBACK_MS)

    popup.once('ready-to-show', () => {
      clearTimeout(fallbackShowTimer)
      revealPopup()
    })

    popup.on('closed', () => {
      clearTimeout(fallbackShowTimer)
      if (this.popupWindow === popup) {
        this.popupWindow = null
        this.openExtensionId = null
      }
    })

    void popup.loadURL(popupUrl)
    return { ok: true }
  }

  public closePopup(): void {
    const win = this.popupWindow
    this.popupWindow = null
    this.openExtensionId = null

    if (win && !win.isDestroyed()) {
      win.close()
    }
  }

  public isPopupOpen(): boolean {
    return this.popupWindow !== null && !this.popupWindow.isDestroyed()
  }

  public getOpenExtensionId(): string | null {
    return this.isPopupOpen() ? this.openExtensionId : null
  }

  private computePopupPosition(
    parentWindow: BrowserWindow,
    anchorRect: ViewportBounds
  ): { x: number; y: number } {
    const contentBounds = parentWindow.getContentBounds()
    const anchorScreenX = Math.round(contentBounds.x + anchorRect.x)
    const anchorScreenY = Math.round(contentBounds.y + anchorRect.y)
    const anchorWidth = Math.max(1, Math.round(anchorRect.width))
    const anchorHeight = Math.max(1, Math.round(anchorRect.height))

    const desiredX = anchorScreenX + anchorWidth - POPUP_WIDTH
    const desiredY = anchorScreenY + anchorHeight + ANCHOR_VERTICAL_GAP

    const display = screen.getDisplayMatching({
      x: anchorScreenX,
      y: anchorScreenY,
      width: anchorWidth,
      height: anchorHeight
    })
    const { workArea } = display

    const minX = workArea.x + SCREEN_MARGIN
    const maxX = Math.max(minX, workArea.x + workArea.width - POPUP_WIDTH - SCREEN_MARGIN)
    const minY = workArea.y + SCREEN_MARGIN
    const maxY = Math.max(minY, workArea.y + workArea.height - POPUP_HEIGHT - SCREEN_MARGIN)

    return {
      x: Math.min(maxX, Math.max(minX, desiredX)),
      y: Math.min(maxY, Math.max(minY, desiredY))
    }
  }
}
