import { BrowserWindow } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_NAME, TOPBAR_HEIGHT } from '@shared/constants'
import { IPC_EVENTS } from '@shared/ipc-channels'
import type {
  BrowserCommandEvent,
  BrowserSnapshot,
  TabSwitcherState,
  ThemeMode
} from '@shared/types'
import { resolveAppIconPath } from './appIcon'

interface WindowTitleBarOverlay {
  color: string
  symbolColor: string
  height: number
}

const THEME_OVERLAY_CONFIG: Record<ThemeMode, WindowTitleBarOverlay> = {
  light: {
    color: '#f5f6f8',
    symbolColor: '#1f2937',
    height: TOPBAR_HEIGHT
  },
  dark: {
    color: '#111318',
    symbolColor: '#e5e7eb',
    height: TOPBAR_HEIGHT
  }
}

/**
 * Gestiona el ciclo de vida, seguridad, barra de título personalizada y comunicación
 * hacia el renderer del BrowserWindow principal de Nexo.
 */
export class MainWindowManager {
  private window: BrowserWindow | null = null

  public createWindow(initialTheme: ThemeMode, onViewportChange: () => void): BrowserWindow {
    const rendererUrl = process.env['ELECTRON_RENDERER_URL']
    const prodHtmlPath = join(__dirname, '../renderer/index.html')
    const overlayOptions = THEME_OVERLAY_CONFIG[initialTheme]

    const appIconPath = resolveAppIconPath()
    const win = new BrowserWindow({
      width: 1360,
      height: 860,
      minWidth: 840,
      minHeight: 560,
      title: APP_NAME,
      ...(appIconPath ? { icon: appIconPath } : {}),
      show: false,
      titleBarStyle: 'hidden',
      titleBarOverlay: overlayOptions,
      backgroundColor: overlayOptions.color,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false
      }
    })

    this.window = win

    // Endurecimiento del contenedor UI: impedir webviews, popups o navegaciones externas accidentales
    win.webContents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

    const allowedUiOrigin = rendererUrl ? new URL(rendererUrl).origin : null
    const allowedProdFileUrl = pathToFileURL(prodHtmlPath).toString()

    win.webContents.on('will-navigate', (event, targetUrl) => {
      if (allowedUiOrigin) {
        try {
          if (new URL(targetUrl).origin === allowedUiOrigin) {
            return
          }
        } catch {
          // URL inválida: bloquear abajo
        }
      } else if (targetUrl === allowedProdFileUrl) {
        return
      }
      event.preventDefault()
    })

    win.once('ready-to-show', () => {
      if (process.env.NEXO_SMOKE_TEST !== '1' && !win.isDestroyed()) {
        win.show()
      }
    })

    win.on('resize', () => {
      onViewportChange()
    })

    win.on('maximize', () => {
      onViewportChange()
    })

    win.on('unmaximize', () => {
      onViewportChange()
    })

    win.on('closed', () => {
      if (this.window === win) {
        this.window = null
      }
    })

    if (rendererUrl) {
      void win.loadURL(rendererUrl)
    } else {
      void win.loadFile(prodHtmlPath)
    }

    return win
  }

  public updateThemeOverlay(theme: ThemeMode): void {
    if (!this.window || this.window.isDestroyed()) {
      return
    }
    const overlayOptions = THEME_OVERLAY_CONFIG[theme]
    try {
      if (typeof this.window.setTitleBarOverlay === 'function') {
        this.window.setTitleBarOverlay(overlayOptions)
      }
    } catch {
      // Algunas plataformas fuera de Windows/Linux pueden no soportar setTitleBarOverlay
    }
    if (overlayOptions.color) {
      this.window.setBackgroundColor(overlayOptions.color)
    }
  }

  public focusChrome(): void {
    if (!this.window || this.window.isDestroyed()) {
      return
    }
    this.window.focus()
    if (!this.window.webContents.isDestroyed()) {
      this.window.webContents.focus()
    }
  }

  public sendState(snapshot: BrowserSnapshot): void {
    if (!this.window || this.window.isDestroyed() || this.window.webContents.isDestroyed()) {
      return
    }
    this.window.webContents.send(IPC_EVENTS.STATE_UPDATED, snapshot)
  }

  public sendCommand(command: BrowserCommandEvent): void {
    if (!this.window || this.window.isDestroyed() || this.window.webContents.isDestroyed()) {
      return
    }
    this.window.webContents.send(IPC_EVENTS.COMMAND, command)
  }

  public sendTabSwitcherState(state: TabSwitcherState): void {
    if (!this.window || this.window.isDestroyed() || this.window.webContents.isDestroyed()) {
      return
    }
    this.window.webContents.send(IPC_EVENTS.TAB_SWITCHER_UPDATED, state)
  }

  public getWindow(): BrowserWindow | null {
    return this.window
  }

  public getContentSize(): { width: number; height: number } {
    if (!this.window || this.window.isDestroyed()) {
      return { width: 0, height: 0 }
    }
    const [width, height] = this.window.getContentSize()
    return { width, height }
  }
}
