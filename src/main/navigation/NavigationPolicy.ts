import type { HandlerDetails, WebContents } from 'electron'
import { isAllowedRemoteUrl } from '@shared/url'
import { resolveAppIconPath } from '../window/appIcon'
import { sanitizeBrowserUserAgent } from './userAgent'

export interface NavigationGuardCallbacks {
  partition: string
  onOpenInNewTab: (url: string) => void
  onBlockedNavigation?: (url: string, reason: string) => void
  isAllowedExtensionUrl?: (url: string) => boolean
}

export interface PopupWindowDecisionInput {
  url: string
  disposition?: string
  frameName?: string
  features?: string
}

const POPUP_FEATURE_PATTERN = /\b(width|height|left|top|popup|menubar|toolbar|location|status)\b/i
const OAUTH_HOST_PATTERN =
  /(^|\.)(accounts\.google\.com|accounts\.youtube\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com|auth\.openai\.com|auth0\.com|okta\.com)$/i
const OAUTH_PATH_PATTERN =
  /\/(oauth|oauth2|authorize|signin\/oauth|v2\/authorize|v3\/signin|signin\/v2|googlepopupredirect|googlepopupcallback)\b/i

function isLikelyAuthPopupUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return (
      OAUTH_HOST_PATTERN.test(parsed.hostname) ||
      OAUTH_PATH_PATTERN.test(parsed.pathname)
    )
  } catch {
    return false
  }
}

/**
 * Determina si una solicitud de window.open debe abrirse como ventana emergente real
 * (conservando referencia de retorno y window.opener para flujos OAuth / Google / Apple / pagos)
 * en lugar de convertirse en una nueva pestaña estándar.
 */
export function shouldAllowPopupWindow(details: PopupWindowDecisionInput): boolean {
  const url = details.url.trim()
  const isBlankBootstrap = url === '' || url === 'about:blank'
  if (isBlankBootstrap) {
    return true
  }

  if (details.disposition === 'new-window') {
    return true
  }

  if (details.features && POPUP_FEATURE_PATTERN.test(details.features)) {
    return true
  }

  const frameName = (details.frameName ?? '').trim()
  if (
    frameName.length > 0 &&
    frameName !== '_blank' &&
    frameName !== '_self' &&
    frameName !== '_top' &&
    frameName !== '_parent'
  ) {
    return true
  }

  if (details.disposition !== 'background-tab' && isLikelyAuthPopupUrl(url)) {
    return true
  }

  return false
}

export function parsePopupDimensions(features: string | undefined): {
  width: number
  height: number
} {
  let width = 540
  let height = 680

  if (features) {
    const widthMatch = /\bwidth\s*=\s*(\d{2,4})\b/i.exec(features)
    const heightMatch = /\bheight\s*=\s*(\d{2,4})\b/i.exec(features)
    if (widthMatch) {
      width = Math.min(1200, Math.max(400, Number.parseInt(widthMatch[1], 10)))
    }
    if (heightMatch) {
      height = Math.min(900, Math.max(460, Number.parseInt(heightMatch[1], 10)))
    }
  }

  return { width, height }
}

export interface BrowserShortcutCallbacks {
  onNewTab: () => void
  onReopenClosedTab: () => void
  onCloseActiveTab: () => void
  onFocusAddressBar: () => void
  onToggleSidebar: () => void
  onReloadActiveTab: () => void
  onGoBack: () => void
  onGoForward: () => void
  onNextTab: () => void
  onPreviousTab: () => void
  onOpenHistory: () => void
  onOpenBookmarks: () => void
  onOpenDownloads: () => void
  onToggleBookmark: () => void
  onOpenCommandPalette?: () => void
  onToggleSidePanel?: () => void
  onToggleDevTools?: () => void
  onOpenConsoleDevTools?: () => void
  onActivateTabByPosition: (position: number) => void
  isTabSwitcherActive?: () => boolean
  onTabSwitcherArrow?: (direction: 'left' | 'right' | 'up' | 'down') => void
  onTabSwitcherModifierRelease?: () => void
  onTabSwitcherCommit?: () => void
  onTabSwitcherCancel?: () => void
}

/**
 * Adjunta guardias de seguridad de navegación sobre un WebContents de contenido remoto:
 * - Bloquea completamente la incrustación de etiquetas <webview>.
 * - Impide navegaciones hacia protocolos no permitidos (javascript:, file:, data:, etc.).
 * - Intercepta window.open / target="_blank" para abrir URLs válidas en una nueva pestaña
 *   sin permitir ventanas emergentes descontroladas.
 */
export function attachNavigationGuards(
  webContents: WebContents,
  callbacks: NavigationGuardCallbacks
): void {
  webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  webContents.on('will-navigate', (event, url) => {
    const currentUrl = webContents.getURL()
    const isSameExtensionOrigin =
      currentUrl.startsWith('chrome-extension://') &&
      callbacks.isAllowedExtensionUrl?.(url) === true
    const isAboutBlank = url === 'about:blank' || url.startsWith('about:blank#')

    if (!isAllowedRemoteUrl(url) && !isSameExtensionOrigin && !isAboutBlank) {
      event.preventDefault()
      callbacks.onBlockedNavigation?.(url, 'Protocolo bloqueado durante la navegación.')
    }
  })

  webContents.setWindowOpenHandler((details: HandlerDetails) => {
    const { url } = details
    const currentUrl = webContents.getURL()
    const isBlankBootstrap = url === '' || url === 'about:blank' || url.startsWith('about:blank#')
    const isExtensionOrigin =
      currentUrl.startsWith('chrome-extension://') &&
      callbacks.isAllowedExtensionUrl?.(url) === true

    if (!isAllowedRemoteUrl(url) && !isExtensionOrigin && !isBlankBootstrap) {
      callbacks.onBlockedNavigation?.(url, 'Protocolo bloqueado en solicitud de nueva ventana.')
      return { action: 'deny' }
    }

    if (shouldAllowPopupWindow(details)) {
      const { width, height } = parsePopupDimensions(details.features)
      const appIconPath = resolveAppIconPath()
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width,
          height,
          minWidth: 360,
          minHeight: 420,
          center: true,
          ...(appIconPath ? { icon: appIconPath } : {}),
          autoHideMenuBar: true,
          show: process.env.NEXO_SMOKE_TEST !== '1',
          webPreferences: {
            partition: callbacks.partition,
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

    callbacks.onOpenInNewTab(url)
    return { action: 'deny' }
  })

  webContents.on('did-create-window', (childWindow) => {
    childWindow.setMenuBarVisibility(false)
    const popupUa = sanitizeBrowserUserAgent(childWindow.webContents.getUserAgent())
    if (popupUa.length > 0) {
      childWindow.webContents.setUserAgent(popupUa)
    }
    if (process.env.NEXO_SMOKE_TEST !== '1' && !childWindow.isDestroyed()) {
      childWindow.focus()
    }
    attachNavigationGuards(childWindow.webContents, callbacks)
  })
}

/**
 * Intercepta los atajos de teclado principales del navegador antes de llegar a la página
 * o a la interfaz de usuario, garantizando comportamiento uniforme en toda la ventana.
 */
export function attachBrowserShortcuts(
  webContents: WebContents,
  callbacks: BrowserShortcutCallbacks
): void {
  webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyUp') {
      if (input.key === 'Control' || input.key === 'Meta') {
        callbacks.onTabSwitcherModifierRelease?.()
      }
      return
    }

    if (input.type !== 'keyDown') {
      return
    }

    if (callbacks.isTabSwitcherActive?.()) {
      if (input.key === 'Escape') {
        event.preventDefault()
        callbacks.onTabSwitcherCancel?.()
        return
      }
      if (input.key === 'Enter') {
        event.preventDefault()
        callbacks.onTabSwitcherCommit?.()
        return
      }
      if (input.key === 'ArrowRight') {
        event.preventDefault()
        callbacks.onTabSwitcherArrow?.('right')
        return
      }
      if (input.key === 'ArrowLeft') {
        event.preventDefault()
        callbacks.onTabSwitcherArrow?.('left')
        return
      }
      if (input.key === 'ArrowDown') {
        event.preventDefault()
        callbacks.onTabSwitcherArrow?.('down')
        return
      }
      if (input.key === 'ArrowUp') {
        event.preventDefault()
        callbacks.onTabSwitcherArrow?.('up')
        return
      }
      if (
        !input.control &&
        !input.meta &&
        input.key !== 'Control' &&
        input.key !== 'Meta' &&
        input.key !== 'Shift'
      ) {
        callbacks.onTabSwitcherModifierRelease?.()
      }
    }

    const keyLower = input.key.toLowerCase()
    const hasPrimaryModifier = (input.control || input.meta) && !input.alt

    // Evaluar Ctrl+Shift+T antes que Ctrl+T para reabrir pestaña cerrada
    if (hasPrimaryModifier && input.shift && keyLower === 't') {
      event.preventDefault()
      callbacks.onReopenClosedTab()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 't') {
      event.preventDefault()
      callbacks.onNewTab()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'w') {
      event.preventDefault()
      callbacks.onCloseActiveTab()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'l') {
      event.preventDefault()
      callbacks.onFocusAddressBar()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'b') {
      event.preventDefault()
      callbacks.onToggleSidebar()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'h') {
      event.preventDefault()
      callbacks.onOpenHistory()
      return
    }

    if (hasPrimaryModifier && input.shift && keyLower === 'o') {
      event.preventDefault()
      callbacks.onOpenBookmarks()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'j') {
      event.preventDefault()
      callbacks.onOpenDownloads()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'd') {
      event.preventDefault()
      callbacks.onToggleBookmark()
      return
    }

    if (hasPrimaryModifier && !input.shift && keyLower === 'k') {
      event.preventDefault()
      callbacks.onOpenCommandPalette?.()
      return
    }

    if (hasPrimaryModifier && input.shift && keyLower === 'a') {
      event.preventDefault()
      callbacks.onToggleSidePanel?.()
      return
    }

    if (
      (!input.control && !input.meta && !input.alt && !input.shift && input.key === 'F12') ||
      (hasPrimaryModifier && input.shift && keyLower === 'i')
    ) {
      event.preventDefault()
      callbacks.onToggleDevTools?.()
      return
    }

    if (hasPrimaryModifier && input.shift && (keyLower === 'j' || keyLower === 'c')) {
      event.preventDefault()
      callbacks.onOpenConsoleDevTools?.()
      return
    }

    if (hasPrimaryModifier && !input.shift && /^[1-9]$/.test(input.key)) {
      event.preventDefault()
      callbacks.onActivateTabByPosition(Number.parseInt(input.key, 10))
      return
    }

    if (
      (hasPrimaryModifier && !input.shift && keyLower === 'r') ||
      (!input.control && !input.meta && !input.alt && input.key === 'F5')
    ) {
      event.preventDefault()
      callbacks.onReloadActiveTab()
      return
    }

    if (input.alt && !input.control && !input.meta && !input.shift && input.key === 'ArrowLeft') {
      event.preventDefault()
      callbacks.onGoBack()
      return
    }

    if (input.alt && !input.control && !input.meta && !input.shift && input.key === 'ArrowRight') {
      event.preventDefault()
      callbacks.onGoForward()
      return
    }

    if (hasPrimaryModifier && input.shift && input.key === 'Tab') {
      event.preventDefault()
      callbacks.onPreviousTab()
      return
    }

    if (hasPrimaryModifier && !input.shift && input.key === 'Tab') {
      event.preventDefault()
      callbacks.onNextTab()
    }
  })
}
