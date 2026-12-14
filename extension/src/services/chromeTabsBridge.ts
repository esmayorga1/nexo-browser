import { isAllowedRemoteUrl } from '@shared/url'
import type {
  ActiveSessionBackup,
  ChromeGroupColor,
  LiveChromeGroup,
  LiveChromeTab,
  SavedTabSnapshot
} from '../types/extension'

const VALID_COLORS = new Set<ChromeGroupColor>([
  'blue',
  'green',
  'purple',
  'orange',
  'red',
  'cyan',
  'pink',
  'grey',
  'yellow'
])

function normalizeGroupColor(raw: string | undefined): ChromeGroupColor {
  if (raw && VALID_COLORS.has(raw as ChromeGroupColor)) {
    return raw as ChromeGroupColor
  }
  return 'blue'
}

function mapRawTabs(rawTabs: readonly chrome.tabs.Tab[]): LiveChromeTab[] {
  return rawTabs
    .filter((tab): tab is chrome.tabs.Tab & { id: number } => typeof tab.id === 'number')
    .sort((a, b) => a.index - b.index)
    .map((tab) => ({
      id: tab.id,
      index: tab.index,
      windowId: tab.windowId,
      title: (tab.title || tab.pendingUrl || tab.url || 'Nueva pestaña').trim(),
      url: (tab.url || tab.pendingUrl || '').trim(),
      favicon: tab.favIconUrl && isAllowedRemoteUrl(tab.favIconUrl) ? tab.favIconUrl : null,
      active: Boolean(tab.active),
      pinned: Boolean(tab.pinned),
      discarded: Boolean(tab.discarded),
      audible: Boolean(tab.audible),
      groupId: typeof tab.groupId === 'number' ? tab.groupId : -1,
      lastAccessed: typeof tab.lastAccessed === 'number' ? tab.lastAccessed : Date.now()
    }))
}

function mapRawGroups(rawGroups: readonly chrome.tabGroups.TabGroup[]): LiveChromeGroup[] {
  return rawGroups.map((group) => ({
    id: group.id,
    windowId: group.windowId,
    title: (group.title ?? '').trim(),
    color: normalizeGroupColor(group.color),
    collapsed: Boolean(group.collapsed)
  }))
}

export async function queryCurrentWindowState(): Promise<{
  windowId: number | null
  tabs: LiveChromeTab[]
  groups: LiveChromeGroup[]
}> {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    return { windowId: null, tabs: [], groups: [] }
  }

  const currentWindow = await chrome.windows.getCurrent()
  const windowId = typeof currentWindow.id === 'number' ? currentWindow.id : null
  const rawTabs = await chrome.tabs.query(windowId !== null ? { windowId } : { currentWindow: true })
  const rawGroups =
    chrome.tabGroups && windowId !== null ? await chrome.tabGroups.query({ windowId }) : []

  return {
    windowId,
    tabs: mapRawTabs(rawTabs),
    groups: mapRawGroups(rawGroups)
  }
}

/**
 * Consulta la ventana normal principal de Chrome de forma fiable desde un Service Worker MV3
 * (donde chrome.windows.getCurrent() no siempre tiene ventana asociada).
 */
export async function queryBestNormalWindowState(): Promise<{
  windowId: number | null
  tabs: LiveChromeTab[]
  groups: LiveChromeGroup[]
}> {
  if (typeof chrome === 'undefined' || !chrome.windows?.getAll || !chrome.tabs) {
    return queryCurrentWindowState()
  }

  const normalWindows = await chrome.windows.getAll({
    populate: true,
    windowTypes: ['normal']
  })
  const validWindows = normalWindows.filter(
    (win): win is chrome.windows.Window & { id: number } => typeof win.id === 'number'
  )
  if (validWindows.length === 0) {
    return { windowId: null, tabs: [], groups: [] }
  }

  // Preferir ventana enfocada con pestañas web reales; si no, la ventana con más pestañas web
  const countRemote = (win: chrome.windows.Window): number =>
    (win.tabs ?? []).filter((t) => isAllowedRemoteUrl((t.url || t.pendingUrl || '').trim())).length

  const sorted = [...validWindows].sort((a, b) => {
    const remoteDiff = countRemote(b) - countRemote(a)
    if (remoteDiff !== 0) return remoteDiff
    if (a.focused !== b.focused) return a.focused ? -1 : 1
    return (b.tabs?.length ?? 0) - (a.tabs?.length ?? 0)
  })

  const chosen = sorted[0]
  const rawTabs = chosen.tabs ?? (await chrome.tabs.query({ windowId: chosen.id }))
  const rawGroups = chrome.tabGroups ? await chrome.tabGroups.query({ windowId: chosen.id }) : []

  return {
    windowId: chosen.id,
    tabs: mapRawTabs(rawTabs),
    groups: mapRawGroups(rawGroups)
  }
}

export async function activateChromeTab(tabId: number): Promise<void> {
  await chrome.tabs.update(tabId, { active: true })
}

export async function closeChromeTabs(tabIds: number | number[]): Promise<void> {
  const list = Array.isArray(tabIds) ? tabIds : [tabIds]
  if (list.length === 0) return
  await chrome.tabs.remove(list)
}

export async function togglePinChromeTab(tabId: number, pinned: boolean): Promise<void> {
  await chrome.tabs.update(tabId, { pinned })
}

export async function createChromeTab(
  url?: string,
  active = true,
  pinned = false,
  windowId?: number
): Promise<number | null> {
  const safeUrl = url && isAllowedRemoteUrl(url) ? url : undefined
  const created = await chrome.tabs.create({
    url: safeUrl,
    active,
    ...(pinned ? { pinned: true } : {}),
    ...(typeof windowId === 'number' ? { windowId } : {})
  })
  return typeof created.id === 'number' ? created.id : null
}

export async function navigateAndPinChromeTab(tabId: number, url: string): Promise<void> {
  if (!isAllowedRemoteUrl(url)) return
  await chrome.tabs.update(tabId, { url, active: true, pinned: true })
}

export async function openChromeAppearanceSettings(): Promise<void> {
  await chrome.tabs.create({ url: 'chrome://settings/appearance', active: true })
}

export async function openChromeShortcutsSettings(): Promise<void> {
  await chrome.tabs.create({ url: 'chrome://extensions/shortcuts', active: true })
}

export async function openChromeStartupSettings(): Promise<void> {
  await chrome.tabs.create({ url: 'chrome://settings/onStartup', active: true })
}

export async function openChromeSiteDataSettings(): Promise<void> {
  await chrome.tabs.create({ url: 'chrome://settings/content/siteData', active: true })
}

export async function duplicateChromeTab(tabId: number): Promise<void> {
  await chrome.tabs.duplicate(tabId)
}

export async function createChromeTabInGroup(groupId: number): Promise<number | null> {
  const created = await chrome.tabs.create({ active: true })
  if (typeof created.id === 'number') {
    await chrome.tabs.group({ tabIds: [created.id], groupId })
    return created.id
  }
  return null
}

export async function moveChromeTab(options: {
  tabId: number
  currentlyPinned: boolean
  currentlyGroupId: number
  targetPinned: boolean
  targetGroupId: number | null
  targetIndex?: number
}): Promise<void> {
  const {
    tabId,
    currentlyPinned,
    currentlyGroupId,
    targetPinned,
    targetGroupId,
    targetIndex
  } = options

  // 1. Si pasa a fijada: desagrupar primero (Chrome no permite pestañas fijadas dentro de grupos)
  if (targetPinned) {
    if (currentlyGroupId >= 0) {
      await chrome.tabs.ungroup([tabId])
    }
    if (!currentlyPinned) {
      await chrome.tabs.update(tabId, { pinned: true })
    }
    if (typeof targetIndex === 'number') {
      await chrome.tabs.move(tabId, { index: targetIndex })
    }
    return
  }

  // 2. Si estaba fijada y pasa a normal o a colección: desfijar primero
  if (currentlyPinned) {
    await chrome.tabs.update(tabId, { pinned: false })
  }

  // 3. Mover a colección destino o sacar de colección
  if (targetGroupId !== null && targetGroupId >= 0) {
    if (currentlyGroupId !== targetGroupId) {
      await chrome.tabs.group({ tabIds: [tabId], groupId: targetGroupId })
    }
    if (typeof targetIndex === 'number') {
      await chrome.tabs.move(tabId, { index: targetIndex })
    }
    return
  }

  // Destino: pestañas abiertas sin colección
  if (currentlyGroupId >= 0) {
    await chrome.tabs.ungroup([tabId])
  }
  if (typeof targetIndex === 'number') {
    await chrome.tabs.move(tabId, { index: targetIndex })
  }
}

export async function discardChromeTab(tabId: number): Promise<boolean> {
  try {
    const result = await chrome.tabs.discard(tabId)
    return Boolean(result)
  } catch {
    return false
  }
}

export async function createChromeGroup(
  tabIds: number[],
  title: string,
  color: ChromeGroupColor,
  windowId?: number
): Promise<number | null> {
  if (tabIds.length === 0) return null
  const groupId = await chrome.tabs.group({
    tabIds,
    ...(typeof windowId === 'number' ? { createProperties: { windowId } } : {})
  })
  await chrome.tabGroups.update(groupId, {
    title: title.trim() || 'Colección',
    color,
    collapsed: false
  })
  return groupId
}

export async function addTabToChromeGroup(tabId: number, groupId: number): Promise<void> {
  await chrome.tabs.group({ tabIds: [tabId], groupId })
}

export async function ungroupChromeTabs(tabIds: number[]): Promise<void> {
  if (tabIds.length === 0) return
  await chrome.tabs.ungroup(tabIds)
}

export async function updateChromeGroup(
  groupId: number,
  patch: { title?: string; color?: ChromeGroupColor; collapsed?: boolean }
): Promise<void> {
  await chrome.tabGroups.update(groupId, patch)
}

/**
 * Abre una lista de pestañas guardadas (restaurando grupos nativos de Chrome si tenían nombre/color).
 */
export async function openSavedTabsWithGroups(
  snapshots: readonly SavedTabSnapshot[],
  fallbackGroup?: { name: string; color: ChromeGroupColor },
  targetWindowId?: number
): Promise<number[]> {
  const safeItems = snapshots.filter((item) => item.url === '' || isAllowedRemoteUrl(item.url))
  if (safeItems.length === 0) {
    const blankId = await createChromeTab(undefined, true, false, targetWindowId)
    if (blankId !== null && fallbackGroup) {
      try {
        await createChromeGroup([blankId], fallbackGroup.name, fallbackGroup.color, targetWindowId)
      } catch {
        // Ignorar si no se pudo agrupar
      }
    }
    return blankId !== null ? [blankId] : []
  }

  const createdIds: number[] = []
  const groupBuckets = new Map<string, { name: string; color: ChromeGroupColor; tabIds: number[] }>()

  for (let i = 0; i < safeItems.length; i++) {
    const item = safeItems[i]
    const tabId = await createChromeTab(item.url || undefined, i === 0, false, targetWindowId)
    if (tabId === null) continue
    createdIds.push(tabId)

    const targetGroupName = fallbackGroup?.name ?? item.groupName ?? null
    const targetGroupColor = fallbackGroup?.color ?? item.groupColor ?? 'blue'

    if (targetGroupName) {
      const bucketKey = `${targetGroupName}::${targetGroupColor}`
      let bucket = groupBuckets.get(bucketKey)
      if (!bucket) {
        bucket = { name: targetGroupName, color: targetGroupColor, tabIds: [] }
        groupBuckets.set(bucketKey, bucket)
      }
      bucket.tabIds.push(tabId)
    }
  }

  for (const bucket of groupBuckets.values()) {
    try {
      await createChromeGroup(bucket.tabIds, bucket.name, bucket.color, targetWindowId)
    } catch {
      // Si el navegador no permite agrupar temporalmente, conservar las pestañas abiertas
    }
  }

  return createdIds
}

/**
 * Restaura una sesión completa respaldada (fijadas + pestañas normales + colecciones/grupos nativos)
 * y vuelve a enfocar la última pestaña activa si estaba registrada.
 */
export async function restoreSessionBackupTabs(
  backup: ActiveSessionBackup,
  existingTabs: readonly LiveChromeTab[],
  targetWindowId?: number
): Promise<number> {
  const existingEmptyTabs = existingTabs.filter((t) => !isAllowedRemoteUrl(t.url))
  const shouldCloseEmptyTabs =
    existingTabs.length > 0 && existingTabs.every((t) => !isAllowedRemoteUrl(t.url))

  let restoredCount = 0
  let tabIdToActivate: number | null = null
  const preferredActiveUrl = backup.activeTabUrl?.trim() || null

  // 1. Restaurar pestañas fijadas
  for (const pinned of backup.pinnedTabs) {
    if (!isAllowedRemoteUrl(pinned.url)) continue
    try {
      const created = await chrome.tabs.create({
        url: pinned.url,
        pinned: true,
        active: false,
        ...(typeof targetWindowId === 'number' ? { windowId: targetWindowId } : {})
      })
      restoredCount += 1
      if (
        tabIdToActivate === null &&
        preferredActiveUrl &&
        pinned.url === preferredActiveUrl &&
        typeof created.id === 'number'
      ) {
        tabIdToActivate = created.id
      }
    } catch {
      // Ignorar URLs individuales si fallan
    }
  }

  // 2. Restaurar pestañas normales y agrupadas en colecciones
  if (backup.tabs.length > 0) {
    const safeItems = backup.tabs.filter((item) => item.url === '' || isAllowedRemoteUrl(item.url))
    const createdIds = await openSavedTabsWithGroups(safeItems, undefined, targetWindowId)
    restoredCount += createdIds.length
    if (tabIdToActivate === null && preferredActiveUrl) {
      const matchIndex = safeItems.findIndex((item) => item.url === preferredActiveUrl)
      if (matchIndex >= 0 && typeof createdIds[matchIndex] === 'number') {
        tabIdToActivate = createdIds[matchIndex]
      }
    }
  }

  // 3. Re-enfocar exactamente la última pestaña activa antes del cierre
  if (tabIdToActivate !== null) {
    try {
      await chrome.tabs.update(tabIdToActivate, { active: true })
    } catch {
      // Ignorar si ya fue cerrada
    }
  }

  // 4. Si la ventana solo tenía "Nueva pestaña" vacía antes de restaurar, cerrarla para dejarla limpia
  if (shouldCloseEmptyTabs && restoredCount > 0) {
    await closeChromeTabs(existingEmptyTabs.map((t) => t.id))
  }

  return restoredCount
}
