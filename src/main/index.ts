import { app, type Event as ElectronEvent, type WebContents } from 'electron'
import { readFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import {
  DEFAULT_PROFILE_ID,
  DEFAULT_WORKSPACE_ID,
  INTERNAL_NEWTAB_URL
} from '@shared/constants'
import type { BrowserSnapshot, DownloadItemState } from '@shared/types'
import { BookmarkService } from './bookmarks/BookmarkService'
import { AppConfigService } from './config/AppConfigService'
import { DownloadService } from './downloads/DownloadService'
import { ChromeExtensionImporter } from './extensions/ChromeExtensionImporter'
import { ChromeExtensionsRuntime } from './extensions/ChromeExtensionsRuntime'
import { ExtensionPopupManager } from './extensions/ExtensionPopupManager'
import { ExtensionService } from './extensions/ExtensionService'
import { HistoryService } from './history/HistoryService'
import { registerIpcHandlers } from './ipc/registerIpcHandlers'
import {
  attachBrowserShortcuts,
  type BrowserShortcutCallbacks
} from './navigation/NavigationPolicy'
import { sanitizeBrowserUserAgent } from './navigation/userAgent'
import { PermissionService } from './permissions/PermissionService'
import { FileStorageAdapter } from './persistence/FileStorageAdapter'
import { SessionPersistenceService } from './persistence/SessionPersistenceService'
import { ProfileSessionService } from './profiles/ProfileSessionService'
import { SidePanelManager } from './panel/SidePanelManager'
import { TabManager } from './tabs/TabManager'
import { TabSwitcherController } from './tabs/TabSwitcherController'
import { ToolsService } from './tools/ToolsService'
import { MainWindowManager } from './window/MainWindowManager'
import { WorkspaceService } from './workspaces/WorkspaceService'

interface WebContentsWithLastPrefs extends WebContents {
  getLastWebPreferences?: () => Record<string, unknown>
}

interface SmokeTestResult {
  ok: boolean
  checks: Record<string, boolean>
  details?: Record<string, unknown>
  error?: string
}

interface AppContext {
  storageDir: string
  storage: FileStorageAdapter
  configService: AppConfigService
  profileService: ProfileSessionService
  workspaceService: WorkspaceService
  windowManager: MainWindowManager
  tabManager: TabManager
  tabSwitcher: TabSwitcherController
  sidePanelManager: SidePanelManager
  sessionPersistence: SessionPersistenceService
  extensionService: ExtensionService
  extensionPopupManager: ExtensionPopupManager
  chromeExtensionsRuntime: ChromeExtensionsRuntime
  historyService: HistoryService
  bookmarkService: BookmarkService
  toolsService: ToolsService
  downloadService: DownloadService
  permissionService: PermissionService
  ensureProfileLoaded: (profileId: string) => Promise<void>
  broadcastState: () => void
}

// Identificador propio en Windows para mostrar el ícono y nombre de Nexo en la barra de tareas
if (process.platform === 'win32') {
  app.setAppUserModelId('com.nexo.browser')
}

// En pruebas automatizadas aislar también el userData de Chromium para no chocar con una instancia abierta de Nexo
if (process.env.NEXO_USER_DATA_DIR) {
  app.setPath('userData', join(process.env.NEXO_USER_DATA_DIR, 'electron-userdata'))
}

// Normalizar el User-Agent global de respaldo antes de crear ventanas o popups OAuth
// (evita filtrar tokens Electron/... o Nexo/... en ventanas emergentes window.open)
const sanitizedFallbackUserAgent = sanitizeBrowserUserAgent(app.userAgentFallback, [app.getName()])
if (sanitizedFallbackUserAgent.length > 0) {
  app.userAgentFallback = sanitizedFallbackUserAgent
}

// Endurecimiento global: impedir cualquier intento de adjuntar <webview> en toda la aplicación
// y garantizar User-Agent limpio en todos los WebContents (incluyendo popups OAuth)
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (attachEvent) => {
    attachEvent.preventDefault()
  })

  const currentUa = contents.getUserAgent()
  const cleanUa = sanitizeBrowserUserAgent(currentUa, [app.getName()])
  if (cleanUa && cleanUa !== currentUa) {
    contents.setUserAgent(cleanUa)
  }
})

let appContext: AppContext | null = null
let isQuitting = false

function waitForNavigationComplete(
  webContents: WebContents,
  expectedUrlFragment: string,
  timeoutMs = 15000,
  waitForFreshLoad = false
): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    if (
      !waitForFreshLoad &&
      !webContents.isDestroyed() &&
      !webContents.isLoading() &&
      webContents.getURL().includes(expectedUrlFragment)
    ) {
      resolvePromise()
      return
    }

    const cleanup = (): void => {
      clearTimeout(timer)
      if (!webContents.isDestroyed()) {
        webContents.removeListener('did-finish-load', onFinishLoad)
        webContents.removeListener('did-navigate', onDidNavigate)
        webContents.removeListener('did-stop-loading', onStopLoading)
        webContents.removeListener('did-fail-load', onFailLoad)
      }
    }

    const checkDone = (): void => {
      if (webContents.isDestroyed()) {
        cleanup()
        rejectPromise(new Error('WebContents destruido durante la espera de navegación.'))
        return
      }
      if (webContents.getURL().includes(expectedUrlFragment) && !webContents.isLoading()) {
        cleanup()
        resolvePromise()
      }
    }

    const onFinishLoad = (): void => {
      if (!webContents.isDestroyed() && webContents.getURL().includes(expectedUrlFragment)) {
        cleanup()
        resolvePromise()
      }
    }

    const onDidNavigate = (): void => {
      // Permite completar navegaciones restauradas desde caché atrás/adelante (BFCache)
      setTimeout(checkDone, 50)
    }

    const onStopLoading = (): void => {
      checkDone()
    }

    const onFailLoad = (
      _event: ElectronEvent,
      errorCode: number,
      errorDescription: string,
      validatedURL: string,
      isMainFrame: boolean
    ): void => {
      if (isMainFrame && errorCode !== -3) {
        cleanup()
        rejectPromise(
          new Error(`Error cargando ${validatedURL}: ${errorDescription} (código ${errorCode})`)
        )
      }
    }

    const timer = setTimeout(() => {
      cleanup()
      rejectPromise(
        new Error(
          `Tiempo agotado esperando la carga de "${expectedUrlFragment}". URL actual: "${
            webContents.isDestroyed() ? 'destruido' : webContents.getURL()
          }"`
        )
      )
    }, timeoutMs)

    webContents.on('did-finish-load', onFinishLoad)
    webContents.on('did-navigate', onDidNavigate)
    webContents.on('did-stop-loading', onStopLoading)
    webContents.on('did-fail-load', onFailLoad)
  })
}

async function readPageSummary(webContents: WebContents): Promise<string> {
  const title = webContents.getTitle()
  let bodyText = ''
  try {
    const raw = (await webContents.executeJavaScript(
      'document.body ? document.body.innerText : ""',
      true
    )) as unknown
    if (typeof raw === 'string') {
      bodyText = raw
    }
  } catch {
    // Si executeJavaScript falla, conservar al menos el título
  }
  return `${title}\n${bodyText}`
}

async function waitForDomAttribute(
  webContents: WebContents,
  attributeName: string,
  expectedValue: string,
  timeoutMs = 2500
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline && !webContents.isDestroyed()) {
    try {
      const value = (await webContents.executeJavaScript(
        `document.documentElement ? document.documentElement.getAttribute(${JSON.stringify(
          attributeName
        )}) : null`,
        true
      )) as unknown
      if (value === expectedValue) {
        return true
      }
    } catch {
      // Reintentar hasta agotar tiempo
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  return false
}

async function waitForCompletedDownload(
  downloadService: DownloadService,
  profileId: string,
  urlFragment: string,
  timeoutMs = 10_000
): Promise<DownloadItemState | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const match = downloadService
      .list(profileId)
      .find((item) => item.url.includes(urlFragment) && item.state === 'completed')
    if (match) {
      return match
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  return null
}

async function runIntegratedSmokeTest(smokeBaseUrl: string, ctx: AppContext): Promise<void> {
  const {
    storageDir,
    configService,
    profileService,
    workspaceService,
    windowManager,
    tabManager,
    tabSwitcher,
    sidePanelManager,
    sessionPersistence,
    extensionService,
    extensionPopupManager,
    chromeExtensionsRuntime,
    historyService,
    bookmarkService,
    toolsService,
    downloadService,
    permissionService,
    ensureProfileLoaded
  } = ctx
  const baseUrl = smokeBaseUrl.replace(/\/+$/, '')
  const page1Url = `${baseUrl}/page1`
  const page2Url = `${baseUrl}/page2`
  const hasChromeSmokeDir = Boolean(process.env.NEXO_CHROME_USER_DATA_DIR)

  const checks: Record<string, boolean> = {
    createTab: false,
    navigatePage1: false,
    page1TitleAndUrl: false,
    navigatePage2: false,
    canGoBack: false,
    goBackToPage1: false,
    blockedJavascriptUrl: false,
    webPreferencesSecurity: false,
    closeTab: false,
    profileCookieIsolation: false,
    createAndSwitchProfile: false,
    secondProfileHasNoPersonalCookie: false,
    secondProfileIndependentCookie: false,
    profilePersistedOnDisk: false,
    deleteProfileAndPreventLastDelete: false,
    workspaceCreateAndSwitch: false,
    tabPinAndUnpin: false,
    tabGroupLifecycle: false,
    ...(hasChromeSmokeDir
      ? {
          chromeDiscoveryAndImport: false,
          extensionActiveInRealPage: false,
          chromeTabsApiAndAutofill: false,
          extensionIsolatedPerProfile: false
        }
      : {}),
    historyRecordedAndSearchable: false,
    bookmarksToggleAndPersistence: false,
    reopenClosedTabWorks: false,
    realFileDownloadCompleted: false,
    permissionPromptAndRulePersistence: false,
    oauthPopupWindowWorks: false,
    mruTabSwitcherWorks: false,
    tabSuspensionAndReactivation: false,
    sidePanelRealNavigationAndIsolation: false,
    toolsLibraryCrudAndPersistence: false,
    sessionSavedForRestart: false
  }

  try {
    // === FASE 1: navegación, historial, seguridad y cierre de pestaña ===

    const createdTab = tabManager.createTab({ activate: true })
    checks.createTab = Boolean(createdTab.id) && tabManager.getActiveTabId() === createdTab.id

    const nav1 = await tabManager.navigateTab(createdTab.id, page1Url)
    const activeView = tabManager.getActiveTabView()
    if (!nav1.ok || !activeView) {
      throw new Error('No se pudo inicializar WebContentsView al navegar a /page1.')
    }
    await waitForNavigationComplete(activeView.webContents, '/page1')
    checks.navigatePage1 = true

    const page1TabState = tabManager.getTabs().find((t) => t.id === createdTab.id)
    const loadedTitle = activeView.webContents.getTitle()
    const loadedUrl = activeView.webContents.getURL()
    checks.page1TitleAndUrl =
      Boolean(page1TabState) &&
      loadedUrl.includes('/page1') &&
      Boolean(page1TabState?.url.includes('/page1')) &&
      loadedTitle.trim().length > 0 &&
      page1TabState?.title === loadedTitle.trim()

    const waitPage2 = waitForNavigationComplete(activeView.webContents, '/page2', 15000, true)
    const nav2 = await tabManager.navigateTab(createdTab.id, page2Url)
    if (!nav2.ok) {
      throw new Error('Falló la navegación hacia /page2.')
    }
    await waitPage2
    checks.navigatePage2 = activeView.webContents.getURL().includes('/page2')

    const page2TabState = tabManager.getTabs().find((t) => t.id === createdTab.id)
    checks.canGoBack =
      activeView.webContents.navigationHistory.canGoBack() === true &&
      page2TabState?.canGoBack === true

    const waitBackToPage1 = waitForNavigationComplete(activeView.webContents, '/page1', 15000, true)
    tabManager.goBack(createdTab.id)
    await waitBackToPage1
    checks.goBackToPage1 = activeView.webContents.getURL().includes('/page1')

    const blockedNav = await tabManager.navigateTab(createdTab.id, 'javascript:alert(1)')
    checks.blockedJavascriptUrl =
      blockedNav.ok === false && activeView.webContents.getURL().includes('/page1')

    const wcWithPrefs = activeView.webContents as WebContentsWithLastPrefs
    const prefs =
      typeof wcWithPrefs.getLastWebPreferences === 'function'
        ? wcWithPrefs.getLastWebPreferences()
        : null

    checks.webPreferencesSecurity =
      prefs !== null &&
      prefs.contextIsolation === true &&
      prefs.nodeIntegration === false &&
      prefs.sandbox === true &&
      prefs.webSecurity === true &&
      prefs.allowRunningInsecureContent === false &&
      prefs.webviewTag === false &&
      !prefs.preload

    tabManager.closeTab(createdTab.id)
    checks.closeTab = !tabManager.getTabs().some((t) => t.id === createdTab.id)

    // === FASE 2: perfiles independientes, cookies aisladas y persistencia ===

    const personalTabId = tabManager.getActiveTabId() ?? tabManager.createTab({ activate: true }).id
    const setPersonalCookieUrl = `${baseUrl}/set-cookie?value=personal_secret`
    const readCookieUrl = `${baseUrl}/read-cookie`

    const navSetPersonal = await tabManager.navigateTab(personalTabId, setPersonalCookieUrl)
    const personalView = tabManager.getActiveTabView()
    if (!navSetPersonal.ok || !personalView) {
      throw new Error('No se pudo navegar a /set-cookie en el perfil Personal.')
    }
    await waitForNavigationComplete(personalView.webContents, '/set-cookie')

    const waitPersonalRead = waitForNavigationComplete(
      personalView.webContents,
      '/read-cookie',
      15000,
      true
    )
    await tabManager.navigateTab(personalTabId, readCookieUrl)
    await waitPersonalRead
    const personalCookieSummary = await readPageSummary(personalView.webContents)
    checks.profileCookieIsolation = personalCookieSummary.includes('personal_secret')

    const createWorkResult = await profileService.createProfile({
      name: 'Trabajo',
      theme: 'dark',
      searchEngineId: 'duckduckgo'
    })
    if (!createWorkResult.ok || !createWorkResult.profile) {
      throw new Error(createWorkResult.error ?? 'No se pudo crear el perfil Trabajo.')
    }
    const workProfile = createWorkResult.profile

    const switchWorkResult = await profileService.switchProfile(workProfile.id)
    if (!switchWorkResult.ok || !switchWorkResult.profile) {
      throw new Error(switchWorkResult.error ?? 'No se pudo cambiar al perfil Trabajo.')
    }
    await ensureProfileLoaded(workProfile.id)
    await configService.setActiveProfileId(workProfile.id)
    windowManager.updateThemeOverlay(workProfile.theme)
    tabManager.handleProfileSwitched(workProfile.id)

    const activeAfterSwitch = profileService.getActiveProfile((id) =>
      tabManager.getTabCountForProfile(id)
    )
    const workTabs = tabManager.getTabs()
    checks.createAndSwitchProfile =
      activeAfterSwitch.id === workProfile.id &&
      activeAfterSwitch.name === 'Trabajo' &&
      activeAfterSwitch.theme === 'dark' &&
      activeAfterSwitch.searchEngineId === 'duckduckgo' &&
      workTabs.length === 1 &&
      workTabs[0].profileId === workProfile.id &&
      workTabs[0].id !== personalTabId

    const workTabId = workTabs[0].id
    const navWorkRead1 = await tabManager.navigateTab(workTabId, readCookieUrl)
    const workView = tabManager.getActiveTabView()
    if (!navWorkRead1.ok || !workView) {
      throw new Error('No se pudo navegar a /read-cookie en el perfil Trabajo.')
    }
    await waitForNavigationComplete(workView.webContents, '/read-cookie')
    const workReadBeforeSet = await readPageSummary(workView.webContents)
    checks.secondProfileHasNoPersonalCookie = !workReadBeforeSet.includes('personal_secret')

    const setWorkCookieUrl = `${baseUrl}/set-cookie?value=trabajo_secret`
    const waitWorkSet = waitForNavigationComplete(
      workView.webContents,
      '/set-cookie',
      15000,
      true
    )
    await tabManager.navigateTab(workTabId, setWorkCookieUrl)
    await waitWorkSet

    const waitWorkRead2 = waitForNavigationComplete(
      workView.webContents,
      '/read-cookie',
      15000,
      true
    )
    await tabManager.navigateTab(workTabId, readCookieUrl)
    await waitWorkRead2
    const workReadAfterSet = await readPageSummary(workView.webContents)

    const switchPersonalBack = await profileService.switchProfile(DEFAULT_PROFILE_ID)
    if (!switchPersonalBack.ok || !switchPersonalBack.profile) {
      throw new Error('No se pudo regresar al perfil Personal.')
    }
    await configService.setActiveProfileId(DEFAULT_PROFILE_ID)
    windowManager.updateThemeOverlay(switchPersonalBack.profile.theme)
    tabManager.handleProfileSwitched(DEFAULT_PROFILE_ID)

    const personalViewAfterReturn = tabManager.getActiveTabView()
    if (!personalViewAfterReturn) {
      throw new Error('La vista del perfil Personal no se conservó al regresar.')
    }
    const waitPersonalReload = waitForNavigationComplete(
      personalViewAfterReturn.webContents,
      '/read-cookie',
      15000,
      true
    )
    tabManager.reloadTab(personalTabId)
    await waitPersonalReload
    const personalReadAfterReturn = await readPageSummary(personalViewAfterReturn.webContents)

    checks.secondProfileIndependentCookie =
      workReadAfterSet.includes('trabajo_secret') &&
      !workReadAfterSet.includes('personal_secret') &&
      personalReadAfterReturn.includes('personal_secret') &&
      !personalReadAfterReturn.includes('trabajo_secret')

    const diskStorage = new FileStorageAdapter(storageDir)
    const persistedProfiles = await diskStorage.listProfiles()
    const persistedWork = persistedProfiles.find((p) => p.id === workProfile.id)
    const persistedWorkConfig = await diskStorage.loadProfileConfig(workProfile.id)
    checks.profilePersistedOnDisk =
      Boolean(persistedWork) &&
      persistedWork?.name === 'Trabajo' &&
      persistedWorkConfig?.theme === 'dark' &&
      persistedWorkConfig?.searchEngineId === 'duckduckgo'

    extensionService.unloadProfileExtensions(workProfile.id)
    historyService.unloadProfile(workProfile.id)
    bookmarkService.unloadProfile(workProfile.id)
    permissionService.unloadProfile(workProfile.id)
    downloadService.unloadProfile(workProfile.id)
    sessionPersistence.cancelProfile(workProfile.id)
    tabManager.destroyProfileTabs(workProfile.id)
    workspaceService.removeProfile(workProfile.id)
    const deleteWorkResult = await profileService.deleteProfile(workProfile.id)
    const profilesAfterDelete = await diskStorage.listProfiles()
    const workConfigAfterDelete = await diskStorage.loadProfileConfig(workProfile.id)
    const deleteLastResult = await profileService.deleteProfile(DEFAULT_PROFILE_ID)

    checks.deleteProfileAndPreventLastDelete =
      deleteWorkResult.ok === true &&
      !profileService.listProfiles().some((p) => p.id === workProfile.id) &&
      !profilesAfterDelete.some((p) => p.id === workProfile.id) &&
      workConfigAfterDelete === null &&
      deleteLastResult.ok === false

    // === FASE 3: espacios de trabajo, fijado, grupos ===

    const generalTabsBefore = tabManager.getTabs()
    const createWsResult = workspaceService.createWorkspace(DEFAULT_PROFILE_ID, {
      name: 'Investigación',
      color: '#0891b2',
      icon: 'compass'
    })
    if (!createWsResult.ok || !createWsResult.workspace) {
      throw new Error(createWsResult.error ?? 'No se pudo crear el espacio Investigación.')
    }
    const researchWs = createWsResult.workspace

    const swResearch = workspaceService.switchWorkspace(DEFAULT_PROFILE_ID, researchWs.id)
    if (!swResearch.ok) {
      throw new Error('No se pudo cambiar al espacio Investigación.')
    }
    tabManager.handleWorkspaceSwitched(researchWs.id)
    const researchTabs = tabManager.getTabs()

    workspaceService.switchWorkspace(DEFAULT_PROFILE_ID, DEFAULT_WORKSPACE_ID)
    tabManager.handleWorkspaceSwitched(DEFAULT_WORKSPACE_ID)
    const generalTabsAfter = tabManager.getTabs()

    workspaceService.switchWorkspace(DEFAULT_PROFILE_ID, researchWs.id)
    tabManager.handleWorkspaceSwitched(researchWs.id)

    checks.workspaceCreateAndSwitch =
      researchTabs.length === 1 &&
      researchTabs[0].workspaceId === researchWs.id &&
      !generalTabsBefore.some((t) => t.id === researchTabs[0].id) &&
      generalTabsAfter.length === generalTabsBefore.length &&
      workspaceService.getActiveWorkspaceId(DEFAULT_PROFILE_ID) === researchWs.id

    const baseResearchTabId = tabManager.getActiveTabId()!
    tabManager.togglePinTab(baseResearchTabId)
    const tabWhenPinned = tabManager.getTabs().find((t) => t.id === baseResearchTabId)
    tabManager.togglePinTab(baseResearchTabId)
    const tabWhenUnpinned = tabManager.getTabs().find((t) => t.id === baseResearchTabId)

    checks.tabPinAndUnpin =
      tabWhenPinned?.isPinned === true &&
      tabWhenPinned?.groupId === null &&
      tabWhenUnpinned?.isPinned === false

    const groupCreateRes = tabManager.createGroup({
      name: 'Docs',
      color: '#059669',
      tabId: baseResearchTabId
    })
    if (!groupCreateRes.ok || !groupCreateRes.group) {
      throw new Error(groupCreateRes.error ?? 'No se pudo crear el grupo Docs.')
    }
    const docsGroupId = groupCreateRes.group.id

    const groupedTabAfterCreate = tabManager.getTabs().find((t) => t.id === baseResearchTabId)
    tabManager.toggleGroupCollapse(docsGroupId)
    const groupCollapsedState = tabManager.getGroups().find((g) => g.id === docsGroupId)

    const renameRes = tabManager.updateGroup({
      groupId: docsGroupId,
      name: 'Documentación',
      color: '#7c3aed'
    })
    const extraGroupTab = tabManager.createTab({ groupId: docsGroupId, activate: false })
    tabManager.moveTab({
      tabId: extraGroupTab.id,
      targetGroupId: docsGroupId,
      targetIndex: 0
    })

    const groupTabsReordered = tabManager
      .getTabs()
      .filter((t) => t.groupId === docsGroupId)
      .sort((a, b) => a.order - b.order)

    checks.tabGroupLifecycle =
      groupedTabAfterCreate?.groupId === docsGroupId &&
      groupCollapsedState?.isCollapsed === true &&
      renameRes.ok === true &&
      renameRes.group?.name === 'Documentación' &&
      renameRes.group?.color === '#7c3aed' &&
      groupTabsReordered.length === 2 &&
      groupTabsReordered[0].id === extraGroupTab.id

    // === MÓDULO EXTENSIONES: importación desde Chrome, ejecución real y aislamiento ===
    let importedRuntimeId: string | null = null
    if (hasChromeSmokeDir) {
      const discovery = await extensionService.discoverChromeExtensions(DEFAULT_PROFILE_ID)
      const chromeProfileWithExt = discovery.profiles.find((p) => p.extensions.length > 0)
      const chromeExt = chromeProfileWithExt?.extensions[0]

      if (discovery.found && chromeProfileWithExt && chromeExt) {
        const importRes = await extensionService.importFromChrome(DEFAULT_PROFILE_ID, {
          chromeProfileDir: chromeProfileWithExt.directoryName,
          chromeExtensionId: chromeExt.chromeExtensionId
        })
        importedRuntimeId = importRes.extension?.runtimeId ?? null

        checks.chromeDiscoveryAndImport =
          Boolean(chromeProfileWithExt.accountEmail) &&
          !chromeExt.name.includes('__MSG_') &&
          importRes.ok === true &&
          importRes.extension?.runtimeId !== null &&
          importRes.extension?.loadError === null
      }

      const isoCreate = await profileService.createProfile({ name: 'AislamientoExt' })
      if (isoCreate.ok && isoCreate.profile) {
        const isoProfile = isoCreate.profile
        await extensionService.ensureProfileExtensionsLoaded(isoProfile.id)
        const isoList = extensionService.listExtensionsForProfile(isoProfile.id)
        const isoSessionExts = profileService
          .getSessionForProfile(isoProfile.id)
          .extensions.getAllExtensions()

        checks.extensionIsolatedPerProfile =
          isoList.length === 0 &&
          (importedRuntimeId === null ||
            !isoSessionExts.some((ext) => ext.id === importedRuntimeId))

        extensionService.unloadProfileExtensions(isoProfile.id)
        historyService.unloadProfile(isoProfile.id)
        bookmarkService.unloadProfile(isoProfile.id)
        permissionService.unloadProfile(isoProfile.id)
        downloadService.unloadProfile(isoProfile.id)
        sessionPersistence.cancelProfile(isoProfile.id)
        tabManager.destroyProfileTabs(isoProfile.id)
        workspaceService.removeProfile(isoProfile.id)
        await profileService.deleteProfile(isoProfile.id)
      }
    }

    // === FASE 4: historial, favoritos, reabrir pestaña cerrada, descarga real y permisos ===

    // A. Historial grabado y buscable
    const allHistory = await historyService.list(DEFAULT_PROFILE_ID)
    const searchPage1History = await historyService.list(DEFAULT_PROFILE_ID, 'Prueba 1')
    const diskHistory = await diskStorage.loadProfileHistory(DEFAULT_PROFILE_ID)
    checks.historyRecordedAndSearchable =
      allHistory.some((entry) => entry.url.includes('/page1')) &&
      allHistory.some((entry) => entry.url.includes('/page2')) &&
      searchPage1History.some((entry) => entry.url.includes('/page1')) &&
      diskHistory.some((entry) => entry.url.includes('/page1'))

    // B. Favoritos toggle, persistencia y aislamiento entre perfiles
    const toggleAddRes = await bookmarkService.toggleUrl(DEFAULT_PROFILE_ID, {
      url: page1Url,
      title: 'Nexo Prueba 1'
    })
    const diskBookmarksAfterAdd = await diskStorage.loadProfileBookmarks(DEFAULT_PROFILE_ID)
    const toggleRemoveRes = await bookmarkService.toggleUrl(DEFAULT_PROFILE_ID, {
      url: page1Url,
      title: 'Nexo Prueba 1'
    })
    const toggleReAddRes = await bookmarkService.toggleUrl(DEFAULT_PROFILE_ID, {
      url: page1Url,
      title: 'Nexo Prueba 1'
    })
    const diskBookmarksFinal = await diskStorage.loadProfileBookmarks(DEFAULT_PROFILE_ID)

    const bmIsoProfileRes = await profileService.createProfile({ name: 'AislamientoFav' })
    let bookmarkIsolated = false
    if (bmIsoProfileRes.ok && bmIsoProfileRes.profile) {
      const bmIsoId = bmIsoProfileRes.profile.id
      await bookmarkService.ensureLoaded(bmIsoId)
      bookmarkIsolated = bookmarkService.list(bmIsoId).length === 0

      extensionService.unloadProfileExtensions(bmIsoId)
      historyService.unloadProfile(bmIsoId)
      bookmarkService.unloadProfile(bmIsoId)
      permissionService.unloadProfile(bmIsoId)
      downloadService.unloadProfile(bmIsoId)
      sessionPersistence.cancelProfile(bmIsoId)
      tabManager.destroyProfileTabs(bmIsoId)
      workspaceService.removeProfile(bmIsoId)
      await profileService.deleteProfile(bmIsoId)
    }

    checks.bookmarksToggleAndPersistence =
      toggleAddRes.ok === true &&
      toggleAddRes.removed === false &&
      diskBookmarksAfterAdd.some((bm) => bm.url === page1Url) &&
      toggleRemoveRes.ok === true &&
      toggleRemoveRes.removed === true &&
      toggleReAddRes.ok === true &&
      toggleReAddRes.removed === false &&
      diskBookmarksFinal.some((bm) => bm.url === page1Url) &&
      bookmarkIsolated

    // C. Reabrir pestaña cerrada (Ctrl+Shift+T)
    const tempCloseTab = tabManager.createTab({ url: page1Url, activate: true })
    const tempCloseView = tabManager.getActiveTabView()
    if (!tempCloseView) {
      throw new Error('No se creó la vista para probar reopenClosedTab.')
    }
    await waitForNavigationComplete(tempCloseView.webContents, '/page1')
    tabManager.closeTab(tempCloseTab.id)

    const reopenedTab = tabManager.reopenLastClosedTab()
    checks.reopenClosedTabWorks =
      reopenedTab !== null &&
      reopenedTab.id !== tempCloseTab.id &&
      reopenedTab.url.includes('/page1')
    if (reopenedTab) {
      tabManager.closeTab(reopenedTab.id)
    }

    // D. Descarga real de archivo mediante will-download en NEXO_DOWNLOADS_DIR
    const downloadTestUrl = `${baseUrl}/download-test`
    const downloadTab = tabManager.createTab({ url: downloadTestUrl, activate: true })
    const completedDownload = await waitForCompletedDownload(
      downloadService,
      DEFAULT_PROFILE_ID,
      '/download-test',
      10_000
    )
    if (completedDownload) {
      try {
        const downloadedText = await readFile(completedDownload.savePath, 'utf8')
        const downloadsRoot = process.env.NEXO_DOWNLOADS_DIR
          ? resolve(process.env.NEXO_DOWNLOADS_DIR)
          : null
        const insideConfiguredDir =
          downloadsRoot === null ||
          !relative(downloadsRoot, resolve(completedDownload.savePath)).startsWith('..')

        checks.realFileDownloadCompleted =
          completedDownload.state === 'completed' &&
          downloadedText.trim().length > 0 &&
          insideConfiguredDir
      } catch {
        checks.realFileDownloadCompleted = false
      }
    }
    tabManager.closeTab(downloadTab.id)

    // E. Solicitud de permiso interactiva + persistencia de regla en permissions.json
    let permissionCallbackValue: boolean | null = null
    const expectedOrigin = new URL(baseUrl).origin
    permissionService.handlePermissionRequest(
      DEFAULT_PROFILE_ID,
      'notifications',
      baseUrl,
      (granted) => {
        permissionCallbackValue = granted
      }
    )
    const pendingReq = permissionService.getPendingRequestForProfile(DEFAULT_PROFILE_ID)
    if (pendingReq && pendingReq.permission === 'notifications' && pendingReq.origin === expectedOrigin) {
      await permissionService.respondToRequest(DEFAULT_PROFILE_ID, {
        requestId: pendingReq.requestId,
        decision: 'allow',
        remember: true
      })
    }
    const diskPermissions = await diskStorage.loadProfilePermissions(DEFAULT_PROFILE_ID)
    checks.permissionPromptAndRulePersistence =
      pendingReq !== null &&
      permissionCallbackValue === true &&
      permissionService.getPendingRequestForProfile(DEFAULT_PROFILE_ID) === null &&
      permissionService.checkPermission(DEFAULT_PROFILE_ID, 'notifications', baseUrl) === true &&
      diskPermissions.some(
        (rule) =>
          rule.origin === expectedOrigin &&
          rule.permission === 'notifications' &&
          rule.decision === 'allow'
      )

    // === Preparar estado exacto para el reinicio real (Ejecución 2) ===
    tabManager.closeTab(extraGroupTab.id)
    tabManager.updateGroup({
      groupId: docsGroupId,
      name: 'Docs',
      color: '#7c3aed',
      isCollapsed: true
    })

    tabManager.activateTab(baseResearchTabId)
    const navGroupedPage2 = await tabManager.navigateTab(baseResearchTabId, page2Url)
    const groupedView = tabManager.getActiveTabView()
    if (!navGroupedPage2.ok || !groupedView) {
      throw new Error('No se pudo cargar /page2 en la pestaña del grupo Docs.')
    }
    await waitForNavigationComplete(groupedView.webContents, '/page2')

    const pinnedTabForRestart = tabManager.createTab({
      url: page1Url,
      isPinned: true,
      activate: true
    })
    const pinnedView = tabManager.getActiveTabView()
    if (!pinnedView) {
      throw new Error('No se pudo cargar /page1 en la pestaña fijada.')
    }
    await waitForNavigationComplete(pinnedView.webContents, '/page1')

    if (hasChromeSmokeDir) {
      checks.extensionActiveInRealPage = await waitForDomAttribute(
        pinnedView.webContents,
        'data-nexo-ext',
        'loaded'
      )

      // Abrir el popup real de la extensión y verificar chrome.tabs.query + chrome.tabs.sendMessage (flujo Bitwarden)
      const installedExts = extensionService.listExtensionsForProfile(DEFAULT_PROFILE_ID)
      const smokeExt = installedExts[0]
      const mainWin = windowManager.getWindow()
      if (smokeExt && smokeExt.runtimeId && smokeExt.popupPath && mainWin) {
        chromeExtensionsRuntime.selectTab(DEFAULT_PROFILE_ID, pinnedView.webContents)
        const popupOutcome = extensionPopupManager.openPopup({
          parentWindow: mainWin,
          partition: profileService.getActiveProfile().partition,
          extensionId: smokeExt.id,
          runtimeId: smokeExt.runtimeId,
          popupPath: smokeExt.popupPath,
          anchorRect: { x: 800, y: 8, width: 32, height: 32 },
          theme: profileService.getActiveProfile().theme
        })
        if (popupOutcome.ok) {
          checks.chromeTabsApiAndAutofill = await waitForDomAttribute(
            pinnedView.webContents,
            'data-nexo-autofill',
            'bitwarden-ready',
            10000
          )
        }
        extensionPopupManager.closePopup()
      }
    }

    // Comprobar apertura real de ventana emergente OAuth (window.open + window.opener.postMessage + UA limpio)
    const oauthPopupUrl = `${baseUrl}/oauth-popup`
    const popupCheckResult = (await pinnedView.webContents.executeJavaScript(
      `new Promise((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), 5000);
        window.addEventListener('message', (event) => {
          if (event.data && event.data.type === 'NEXO_OAUTH_OK') {
            clearTimeout(timer);
            const httpUa = String(event.data.httpUa || '');
            const navUa = String(event.data.navUa || '');
            const leakPattern = /(Electron|nexo-browser|Nexo)\\//i;
            const uaClean = httpUa.length > 0 && navUa.length > 0 && !leakPattern.test(httpUa) && !leakPattern.test(navUa);
            resolve(uaClean ? 'ok' : 'ua-leak:' + httpUa + '|' + navUa);
          }
        });
        const popup = window.open(${JSON.stringify(oauthPopupUrl)}, 'nexo_oauth_test', 'width=500,height=600');
        if (!popup) {
          clearTimeout(timer);
          resolve('blocked');
        }
      })`,
      true
    )) as unknown
    checks.oauthPopupWindowWorks = popupCheckResult === 'ok'

    // Comprobar Ctrl+Tab MRU: toque rápido vuelve a la última pestaña y sostener abre el selector visual
    tabSwitcher.handleStep('next')
    tabSwitcher.handleModifierRelease()
    const switchedToPrevious = tabManager.getActiveTabId() === baseResearchTabId

    tabSwitcher.handleStep('next')
    tabSwitcher.handleModifierRelease()
    const switchedBackToPinned = tabManager.getActiveTabId() === pinnedTabForRestart.id

    tabSwitcher.handleStep('next')
    await new Promise((r) => setTimeout(r, 200))
    const openedVisualSwitcher = tabSwitcher.isVisible()
    tabSwitcher.handleEscape()
    const closedVisualSwitcher =
      !tabSwitcher.isActive() && tabManager.getActiveTabId() === pinnedTabForRestart.id

    checks.mruTabSwitcherWorks =
      switchedToPrevious && switchedBackToPinned && openedVisualSwitcher && closedVisualSwitcher

    // === FASE 6: Suspensión de pestañas (ahorro de memoria) + Panel lateral real ===
    const suspendedOk = tabManager.suspendTab(baseResearchTabId)
    const afterSuspendState = tabManager.getTabs().find((t) => t.id === baseResearchTabId)
    const statsAfterSuspend = tabManager.getMemoryStats(
      profileService.getActiveAutoSuspendMinutes()
    )
    tabManager.activateTab(baseResearchTabId)
    const reactivatedView = tabManager.getActiveTabView()
    let reactivatedLoaded = false
    if (reactivatedView) {
      await waitForNavigationComplete(reactivatedView.webContents, '/page2', 12000)
      reactivatedLoaded = reactivatedView.webContents.getURL().includes('/page2')
    }
    const afterReactivateState = tabManager.getTabs().find((t) => t.id === baseResearchTabId)
    tabManager.activateTab(pinnedTabForRestart.id)

    checks.tabSuspensionAndReactivation =
      suspendedOk &&
      afterSuspendState?.isSuspended === true &&
      statsAfterSuspend.suspendedCount >= 1 &&
      reactivatedLoaded &&
      afterReactivateState?.isSuspended === false

    const sidePanelNav = await sidePanelManager.navigate(page1Url)
    const sidePanelView = sidePanelManager.getActiveView()
    let sidePanelLoaded = false
    let sidePanelHardened = false
    if (sidePanelNav.ok && sidePanelView) {
      await waitForNavigationComplete(sidePanelView.webContents, '/page1', 12000)
      sidePanelLoaded = sidePanelView.webContents.getURL().includes('/page1')
      const spPrefs = (sidePanelView.webContents as WebContentsWithLastPrefs).getLastWebPreferences?.()
      sidePanelHardened =
        spPrefs !== undefined &&
        spPrefs['contextIsolation'] === true &&
        spPrefs['nodeIntegration'] === false &&
        spPrefs['sandbox'] === true &&
        spPrefs['webSecurity'] === true
    }
    sidePanelManager.toggle(false)
    checks.sidePanelRealNavigationAndIsolation =
      sidePanelNav.ok &&
      sidePanelLoaded &&
      sidePanelHardened &&
      sidePanelManager.getState().isOpen === false

    // Comprobar biblioteca de Herramientas (categorías, guardado, favicon automático y persistencia)
    const customCatRes = await toolsService.createCategory(DEFAULT_PROFILE_ID, {
      name: 'Automatización',
      color: '#0891b2'
    })
    const addedToolRes = customCatRes.ok && customCatRes.category
      ? await toolsService.addTool(DEFAULT_PROFILE_ID, {
          name: 'Herramienta Demo',
          url: page1Url,
          description: 'Referencia de prueba en biblioteca personal',
          categoryId: customCatRes.category.id
        })
      : { ok: false }
    const toolsLib = toolsService.getLibrary(DEFAULT_PROFILE_ID)
    checks.toolsLibraryCrudAndPersistence =
      customCatRes.ok &&
      addedToolRes.ok &&
      toolsLib.categories.some((c) => c.name === 'Inteligencia Artificial') &&
      toolsLib.categories.some((c) => c.name === 'Automatización') &&
      toolsLib.items.some(
        (item) => item.name === 'Herramienta Demo' && item.favicon !== null && item.url === page1Url
      )

    await sessionPersistence.flushAll()
    const savedSession = await diskStorage.loadProfileSession(DEFAULT_PROFILE_ID)
    const savedDocsGroup = savedSession?.groups.find(
      (g) => g.workspaceId === researchWs.id && g.name === 'Docs'
    )
    const savedPinnedTab = savedSession?.tabs.find(
      (t) => t.id === pinnedTabForRestart.id && t.isPinned && t.url.includes('/page1')
    )
    const savedGroupedTab = savedSession?.tabs.find(
      (t) =>
        t.id === baseResearchTabId &&
        t.groupId === savedDocsGroup?.id &&
        t.url.includes('/page2')
    )

    checks.sessionSavedForRestart =
      savedSession !== null &&
      savedSession.activeWorkspaceId === researchWs.id &&
      savedDocsGroup?.isCollapsed === true &&
      savedDocsGroup?.color === '#7c3aed' &&
      Boolean(savedPinnedTab) &&
      Boolean(savedGroupedTab)

    const allOk = Object.values(checks).every(Boolean)
    const result: SmokeTestResult = {
      ok: allOk,
      checks,
      details: {
        page1Title: loadedTitle,
        page1Url: loadedUrl,
        blockedError: blockedNav.error ?? null,
        webPreferencesChecked: prefs !== null,
        workProfileId: workProfile.id,
        deleteLastError: deleteLastResult.error ?? null,
        researchWorkspaceId: researchWs.id,
        importedExtensionRuntimeId: importedRuntimeId,
        downloadedFilePath: completedDownload?.savePath ?? null
      }
    }

    console.log(`NEXO_SMOKE_RESULT=${JSON.stringify(result)}`)
    extensionPopupManager.closePopup()
    sidePanelManager.destroyAll()
    tabManager.destroyAll()
    app.exit(allOk ? 0 : 1)
  } catch (error) {
    const result: SmokeTestResult = {
      ok: false,
      checks,
      error: error instanceof Error ? error.message : String(error)
    }
    console.log(`NEXO_SMOKE_RESULT=${JSON.stringify(result)}`)
    extensionPopupManager.closePopup()
    tabManager.destroyAll()
    app.exit(1)
  }
}

async function runRestoreSmokeTest(ctx: AppContext): Promise<void> {
  const {
    profileService,
    workspaceService,
    tabManager,
    sidePanelManager,
    extensionService,
    extensionPopupManager,
    bookmarkService,
    toolsService,
    permissionService
  } = ctx
  const hasChromeSmokeDir = Boolean(process.env.NEXO_CHROME_USER_DATA_DIR)

  const checks: Record<string, boolean> = {
    restoredWorkspaces: false,
    restoredCollapsedGroup: false,
    restoredPinnedAndGroupedTabs: false,
    lazyRestoreLoadsRealPage: false,
    restoredBookmarksAndPermissions: false,
    restoredToolsLibrary: false,
    ...(hasChromeSmokeDir ? { restoredExtensionsLoaded: false } : {})
  }

  try {
    const activeProfile = profileService.getActiveProfile()
    const workspaces = workspaceService.listWorkspaces(activeProfile.id)
    const activeWorkspace = workspaceService.getActiveWorkspace(activeProfile.id)

    checks.restoredWorkspaces =
      workspaces.some((ws) => ws.name === 'General') &&
      workspaces.some((ws) => ws.name === 'Investigación') &&
      activeWorkspace.name === 'Investigación'

    const restoredGroups = tabManager.getGroups()
    const docsGroup = restoredGroups.find((g) => g.name === 'Docs')
    checks.restoredCollapsedGroup =
      Boolean(docsGroup) &&
      docsGroup?.isCollapsed === true &&
      docsGroup?.color === '#7c3aed'

    const restoredTabs = tabManager.getTabs()
    const pinnedTab = restoredTabs.find((t) => t.isPinned && t.url.includes('/page1'))
    const groupedTab = restoredTabs.find(
      (t) => Boolean(docsGroup) && t.groupId === docsGroup?.id && t.url.includes('/page2')
    )
    checks.restoredPinnedAndGroupedTabs = Boolean(pinnedTab) && Boolean(groupedTab)

    if (pinnedTab && groupedTab) {
      tabManager.activateTab(pinnedTab.id)
      const view1 = tabManager.getActiveTabView()
      if (!view1) {
        throw new Error('No se materializó el WebContentsView de la pestaña fijada restaurada.')
      }
      await waitForNavigationComplete(view1.webContents, '/page1')
      const title1 = view1.webContents.getTitle()

      tabManager.activateTab(groupedTab.id)
      const view2 = tabManager.getActiveTabView()
      if (!view2) {
        throw new Error('No se materializó el WebContentsView de la pestaña agrupada restaurada.')
      }
      await waitForNavigationComplete(view2.webContents, '/page2')
      const title2 = view2.webContents.getTitle()

      checks.lazyRestoreLoadsRealPage =
        title1 === 'Nexo Prueba 1' && title2 === 'Nexo Prueba 2'
    }

    const restoredBookmarks = bookmarkService.list(activeProfile.id)
    const restoredPermissions = permissionService.listRules(activeProfile.id)
    const notifRule = restoredPermissions.find(
      (rule) => rule.permission === 'notifications' && rule.decision === 'allow'
    )
    checks.restoredBookmarksAndPermissions =
      restoredBookmarks.some((bm) => bm.url.includes('/page1')) &&
      Boolean(notifRule) &&
      permissionService.checkPermission(activeProfile.id, 'notifications', notifRule?.origin) ===
        true

    const restoredTools = toolsService.getLibrary(activeProfile.id)
    checks.restoredToolsLibrary =
      restoredTools.categories.some((c) => c.name === 'Automatización') &&
      restoredTools.items.some((item) => item.name === 'Herramienta Demo')

    if (hasChromeSmokeDir) {
      const restoredExts = extensionService.listExtensionsForProfile(activeProfile.id)
      checks.restoredExtensionsLoaded =
        restoredExts.length > 0 &&
        restoredExts.some((ext) => ext.enabled && ext.runtimeId !== null && ext.loadError === null)
    }

    const allOk = Object.values(checks).every(Boolean)
    const result: SmokeTestResult = {
      ok: allOk,
      checks,
      details: {
        activeProfileId: activeProfile.id,
        activeWorkspaceName: activeWorkspace.name,
        restoredTabCount: restoredTabs.length,
        restoredGroupCount: restoredGroups.length,
        restoredBookmarkCount: restoredBookmarks.length,
        restoredPermissionCount: restoredPermissions.length,
        restoredExtensionCount: extensionService.listExtensionsForProfile(activeProfile.id).length
      }
    }

    console.log(`NEXO_SMOKE_RESULT=${JSON.stringify(result)}`)
    extensionPopupManager.closePopup()
    sidePanelManager.destroyAll()
    tabManager.destroyAll()
    app.exit(allOk ? 0 : 1)
  } catch (error) {
    const result: SmokeTestResult = {
      ok: false,
      checks,
      error: error instanceof Error ? error.message : String(error)
    }
    console.log(`NEXO_SMOKE_RESULT=${JSON.stringify(result)}`)
    extensionPopupManager.closePopup()
    tabManager.destroyAll()
    app.exit(1)
  }
}

async function bootstrap(): Promise<void> {
  const storageDir = process.env.NEXO_USER_DATA_DIR || join(app.getPath('userData'), 'nexo-data')
  const storage = new FileStorageAdapter(storageDir)

  const configService = new AppConfigService(storage)
  await configService.load()

  const windowManager = new MainWindowManager()

  let tabManager!: TabManager
  let sidePanelManager!: SidePanelManager
  let sessionPersistence!: SessionPersistenceService
  let profileService!: ProfileSessionService
  let workspaceService!: WorkspaceService
  let extensionService!: ExtensionService
  let historyService!: HistoryService
  let bookmarkService!: BookmarkService
  let toolsService!: ToolsService
  let downloadService!: DownloadService
  let permissionService!: PermissionService

  const buildSnapshot = (): BrowserSnapshot => {
    const getTabCount = (profileId: string): number => tabManager.getTabCountForProfile(profileId)
    const activeProfile = profileService.getActiveProfile(getTabCount)
    const profiles = profileService.listProfiles(getTabCount)
    const getWsTabCount = (workspaceId: string): number =>
      tabManager.getTabCountForWorkspace(activeProfile.id, workspaceId)
    const activeWorkspace = workspaceService.getActiveWorkspace(activeProfile.id, getWsTabCount)
    const workspaces = workspaceService.listWorkspaces(activeProfile.id, getWsTabCount)
    const config = configService.getConfig()

    return {
      tabs: tabManager.getTabs(),
      groups: tabManager.getGroups(),
      extensions: extensionService.listExtensionsForProfile(activeProfile.id),
      bookmarks: bookmarkService.list(activeProfile.id),
      tools: toolsService.getLibrary(activeProfile.id),
      downloads: downloadService.list(activeProfile.id),
      permissions: permissionService.listRules(activeProfile.id),
      pendingPermission: permissionService.getPendingRequestForProfile(activeProfile.id),
      memoryStats: tabManager.getMemoryStats(profileService.getActiveAutoSuspendMinutes()),
      sidePanel: sidePanelManager.getState(),
      activeTabId: tabManager.getActiveTabId(),
      activeProfile,
      profiles,
      activeWorkspace,
      workspaces,
      theme: activeProfile.theme,
      searchEngineId: activeProfile.searchEngineId,
      quickLinks: profileService.getActiveQuickLinks(),
      favorites: profileService.getActiveFavorites(),
      isSidebarOpen: config.isSidebarOpen,
      sidebarWidth: config.sidebarWidth
    }
  }

  const broadcastState = (): void => {
    if (!tabManager || !profileService || !sidePanelManager) {
      return
    }
    windowManager.sendState(buildSnapshot())
  }

  historyService = new HistoryService(storage)
  bookmarkService = new BookmarkService(storage)
  toolsService = new ToolsService(storage)
  permissionService = new PermissionService(storage, broadcastState)
  downloadService = new DownloadService(storage, broadcastState)

  profileService = new ProfileSessionService(storage, {
    permissionService,
    downloadService
  })
  await profileService.initialize(configService.getActiveProfileId())

  // Sincronizar perfil activo persistido si el previo ya no existía en disco
  const initialActiveProfile = profileService.getActiveProfile()
  if (initialActiveProfile.id !== configService.getActiveProfileId()) {
    await configService.setActiveProfileId(initialActiveProfile.id)
  }

  workspaceService = new WorkspaceService(() => profileService.getActiveProfile().id)
  const chromeImporter = new ChromeExtensionImporter()
  extensionService = new ExtensionService({
    storage,
    profileService,
    chromeImporter
  })

  const extensionPopupManager = new ExtensionPopupManager((externalUrl) => {
    const activeProfileId = profileService.getActiveProfile().id
    if (extensionService.isLoadedExtensionUrl(activeProfileId, externalUrl)) {
      tabManager.createTabForExtension(activeProfileId, { url: externalUrl, active: true })
    } else {
      tabManager.createTab({ url: externalUrl, activate: true })
    }
  })

  const chromeExtensionsRuntime = new ChromeExtensionsRuntime({
    getMainWindow: () => windowManager.getWindow(),
    createTabForExtension: (profileId, options) =>
      tabManager.createTabForExtension(profileId, options),
    selectTabByWebContents: (profileId, webContents) => {
      tabManager.activateTabByWebContents(profileId, webContents)
    },
    removeTabByWebContents: (profileId, webContents) => {
      tabManager.closeTabByWebContents(profileId, webContents)
    },
    isAllowedExtensionUrl: (profileId, rawUrl) =>
      extensionService.isLoadedExtensionUrl(profileId, rawUrl)
  })
  extensionService.setRuntime(chromeExtensionsRuntime)

  const handleStateChanged = (): void => {
    broadcastState()
    if (sessionPersistence) {
      sessionPersistence.scheduleSave(profileService.getActiveProfile().id)
    }
  }

  let tabSwitcher!: TabSwitcherController

  const shortcutCallbacks: BrowserShortcutCallbacks = {
    onNewTab: () => {
      tabSwitcher.cancel()
      tabManager.createTab({ url: INTERNAL_NEWTAB_URL, activate: true })
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'focus-address-bar' })
    },
    onReopenClosedTab: () => {
      tabSwitcher.cancel()
      tabManager.reopenLastClosedTab()
    },
    onCloseActiveTab: () => {
      tabSwitcher.cancel()
      const activeTabId = tabManager.getActiveTabId()
      if (activeTabId) {
        tabManager.closeTab(activeTabId)
      }
    },
    onFocusAddressBar: () => {
      tabSwitcher.cancel()
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'focus-address-bar' })
    },
    onToggleSidebar: () => {
      windowManager.sendCommand({ type: 'toggle-sidebar' })
    },
    onReloadActiveTab: () => {
      const activeTabId = tabManager.getActiveTabId()
      if (activeTabId) {
        tabManager.reloadTab(activeTabId)
      }
    },
    onGoBack: () => {
      const activeTabId = tabManager.getActiveTabId()
      if (activeTabId) {
        tabManager.goBack(activeTabId)
      }
    },
    onGoForward: () => {
      const activeTabId = tabManager.getActiveTabId()
      if (activeTabId) {
        tabManager.goForward(activeTabId)
      }
    },
    onNextTab: () => {
      tabSwitcher.handleStep('next')
    },
    onPreviousTab: () => {
      tabSwitcher.handleStep('prev')
    },
    onOpenHistory: () => {
      tabSwitcher.cancel()
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'open-hub', hubTab: 'history' })
    },
    onOpenBookmarks: () => {
      tabSwitcher.cancel()
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'open-hub', hubTab: 'bookmarks' })
    },
    onOpenDownloads: () => {
      tabSwitcher.cancel()
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'open-hub', hubTab: 'downloads' })
    },
    onToggleBookmark: () => {
      tabSwitcher.cancel()
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'toggle-bookmark' })
    },
    onOpenCommandPalette: () => {
      tabSwitcher.cancel()
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'open-command-palette' })
    },
    onToggleSidePanel: () => {
      tabSwitcher.cancel()
      sidePanelManager.toggle()
    },
    onToggleDevTools: () => {
      tabSwitcher.cancel()
      tabManager.toggleActiveTabDevTools(false)
    },
    onOpenConsoleDevTools: () => {
      tabSwitcher.cancel()
      tabManager.toggleActiveTabDevTools(true)
    },
    onActivateTabByPosition: (position: number) => {
      tabSwitcher.cancel()
      tabManager.activateTabByPosition(position)
    },
    isTabSwitcherActive: () => tabSwitcher.isActive(),
    onTabSwitcherArrow: (direction) => {
      tabSwitcher.handleArrow(direction)
    },
    onTabSwitcherModifierRelease: () => {
      tabSwitcher.handleModifierRelease()
    },
    onTabSwitcherCommit: () => {
      tabSwitcher.handleEnter()
    },
    onTabSwitcherCancel: () => {
      tabSwitcher.handleEscape()
    }
  }

  tabManager = new TabManager({
    windowManager,
    profileService,
    workspaceService,
    configService,
    shortcutCallbacks,
    onStateChanged: handleStateChanged,
    onHistoryVisit: (profileId, visit) => {
      void historyService.recordVisit(profileId, visit)
    },
    onRequestSaveTool: () => {
      windowManager.focusChrome()
      windowManager.sendCommand({ type: 'open-save-tool' })
    }
  })
  tabManager.setChromeExtensionsRuntime(chromeExtensionsRuntime, (profileId, url) =>
    extensionService.isLoadedExtensionUrl(profileId, url)
  )

  sidePanelManager = new SidePanelManager({
    windowManager,
    profileService,
    shortcutCallbacks,
    onOpenInNewTab: (externalUrl) => {
      tabManager.createTab({ url: externalUrl, activate: true })
    },
    onStateChanged: broadcastState
  })

  tabSwitcher = new TabSwitcherController({
    getMruItems: () => tabManager.getActiveWorkspaceTabsByMru(),
    captureTabThumbnail: (tabId) => tabManager.captureTabThumbnail(tabId),
    activateTab: (tabId) => tabManager.activateTab(tabId),
    closeTab: (tabId) => tabManager.closeTab(tabId),
    setSwitcherOverlayVisible: (visible) => {
      tabManager.setSwitcherOverlayVisible(visible)
      sidePanelManager.setSwitcherOverlayVisible(visible)
    },
    focusChrome: () => windowManager.focusChrome(),
    emitState: (state) => windowManager.sendTabSwitcherState(state)
  })

  sessionPersistence = new SessionPersistenceService({
    storage,
    exportSession: (profileId) => tabManager.exportProfileSession(profileId),
    getLoadedProfileIds: () => tabManager.getLoadedProfileIds()
  })

  const ensureProfileLoaded = async (profileId: string): Promise<void> => {
    await Promise.all([
      historyService.ensureLoaded(profileId),
      bookmarkService.ensureLoaded(profileId),
      toolsService.ensureLoaded(profileId),
      permissionService.ensureLoaded(profileId),
      downloadService.ensureLoaded(profileId)
    ])
    await extensionService.ensureProfileExtensionsLoaded(profileId)
    if (!tabManager.hasRestoredProfile(profileId)) {
      const savedSession = await storage.loadProfileSession(profileId)
      tabManager.restoreProfileSession(profileId, savedSession)
    }
  }

  appContext = {
    storageDir,
    storage,
    configService,
    profileService,
    workspaceService,
    windowManager,
    tabManager,
    tabSwitcher,
    sidePanelManager,
    sessionPersistence,
    extensionService,
    extensionPopupManager,
    chromeExtensionsRuntime,
    historyService,
    bookmarkService,
    toolsService,
    downloadService,
    permissionService,
    ensureProfileLoaded,
    broadcastState
  }

  const mainWindow = windowManager.createWindow(initialActiveProfile.theme, () => {
    tabManager.reapplyActiveBounds()
    sidePanelManager.reapplyBounds()
  })

  // Atajos de teclado también activos cuando el foco está en el chrome de React
  attachBrowserShortcuts(mainWindow.webContents, shortcutCallbacks)

  // Cancelar selector Ctrl+Tab si el usuario cambia a otra aplicación de Windows
  mainWindow.on('blur', () => {
    tabSwitcher.cancel()
  })

  registerIpcHandlers({
    windowManager,
    configService,
    profileService,
    workspaceService,
    tabManager,
    tabSwitcher,
    sidePanelManager,
    sessionPersistence,
    extensionService,
    extensionPopupManager,
    chromeExtensionsRuntime,
    historyService,
    bookmarkService,
    toolsService,
    downloadService,
    permissionService,
    ensureProfileLoaded,
    getSnapshot: buildSnapshot,
    broadcastState
  })

  // Monitor periódico de ahorro de memoria (auto-suspensión de pestañas inactivas)
  const autoSuspendInterval = setInterval(() => {
    if (isQuitting) return
    const activeProfileId = profileService.getActiveProfile().id
    const threshold = profileService.getActiveAutoSuspendMinutes()
    tabManager.runAutoSuspendSweep(activeProfileId, threshold)
  }, 60_000)

  mainWindow.once('closed', () => {
    clearInterval(autoSuspendInterval)
  })

  // Cargar datos de Fase 4, extensiones y restaurar sesión del perfil activo
  await ensureProfileLoaded(initialActiveProfile.id)

  mainWindow.webContents.once('did-finish-load', () => {
    broadcastState()

    if (process.env.NEXO_SMOKE_TEST === '1' && appContext) {
      if (process.env.NEXO_SMOKE_RESTORE_CHECK === '1') {
        void runRestoreSmokeTest(appContext)
      } else if (process.env.NEXO_SMOKE_URL) {
        void runIntegratedSmokeTest(process.env.NEXO_SMOKE_URL, appContext)
      }
    }
  })
}

void app.whenReady().then(() => {
  void bootstrap()
})

app.on('before-quit', (event) => {
  if (isQuitting || !appContext) {
    return
  }
  isQuitting = true
  event.preventDefault()

  const ctx = appContext
  ctx.tabSwitcher.destroy()
  ctx.sidePanelManager.destroyAll()
  ctx.extensionPopupManager.closePopup()
  ctx.chromeExtensionsRuntime.destroyAll()

  void Promise.allSettled([
    ctx.sessionPersistence.flushAll(),
    ctx.profileService.flushSessionsForQuit(ctx.tabManager.getLoadedProfileIds(), (profileId) =>
      ctx.tabManager.getPinnedTabUrlsForProfile(profileId)
    )
  ]).finally(() => {
    ctx.tabManager.destroyAll()
    app.quit()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
