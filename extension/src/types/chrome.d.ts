declare namespace chrome {
  namespace runtime {
    const id: string
    const lastError: { message?: string } | undefined
    const lastError: { message?: string } | undefined

    interface MessageSender {
      tab?: tabs.Tab
      id?: string
      url?: string
    }

    const onInstalled: {
      addListener(callback: () => void): void
    }

    const onStartup: {
      addListener(callback: () => void): void
    }

    const onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response?: unknown) => void
        ) => boolean | void
      ): void
      removeListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response?: unknown) => void
        ) => boolean | void
      ): void
    }

    interface Port {
      name: string
      postMessage(message: unknown): void
      disconnect(): void
      onMessage: {
        addListener(callback: (message: unknown, port: Port) => void): void
        removeListener(callback: (message: unknown, port: Port) => void): void
      }
      onDisconnect: {
        addListener(callback: (port: Port) => void): void
        removeListener(callback: (port: Port) => void): void
      }
    }

    function connect(connectInfo?: { name?: string }): Port
    function connectNative(application: string): Port

    const onConnect: {
      addListener(callback: (port: Port) => void): void
      removeListener(callback: (port: Port) => void): void
    }

    function sendMessage<T = unknown>(message: unknown): Promise<T>
  }

  namespace contextMenus {
    type ContextType = 'all' | 'page' | 'frame' | 'selection' | 'link' | 'image' | 'video' | 'audio'

    interface OnClickData {
      menuItemId: string | number
    }

    function create(
      createProperties: {
        id: string
        title: string
        contexts?: ContextType[]
      },
      callback?: () => void
    ): string | number

    function removeAll(callback?: () => void): void

    const onClicked: {
      addListener(callback: (info: OnClickData, tab?: tabs.Tab) => void): void
    }
  }

  namespace sidePanel {
    function setPanelBehavior(options: { openPanelOnActionClick?: boolean }): Promise<void>
    function open(options: { windowId?: number; tabId?: number }): Promise<void>
  }

  namespace commands {
    const onCommand: {
      addListener(callback: (command: string, tab?: tabs.Tab) => void): void
    }
  }

  namespace alarms {
    interface Alarm {
      name: string
      scheduledTime: number
      periodInMinutes?: number
    }

    function create(
      name: string,
      alarmInfo: { delayInMinutes?: number; periodInMinutes?: number }
    ): Promise<void> | void

    function clear(name: string): Promise<boolean>

    const onAlarm: {
      addListener(callback: (alarm: Alarm) => void): void
    }
  }

  namespace windows {
    type WindowState = 'normal' | 'minimized' | 'maximized' | 'fullscreen' | 'locked-fullscreen'
    type WindowType = 'normal' | 'popup' | 'panel' | 'app' | 'devtools'

    interface Window {
      id?: number
      focused: boolean
      state?: WindowState
      type?: WindowType
      left?: number
      top?: number
      width?: number
      height?: number
      tabs?: tabs.Tab[]
    }

    const WINDOW_ID_NONE: number

    function getCurrent(): Promise<Window>
    function getAll(queryOptions?: {
      populate?: boolean
      windowTypes?: WindowType[]
    }): Promise<Window[]>
    function update(windowId: number, updateInfo: { focused?: boolean }): Promise<Window>

    const onCreated: {
      addListener(callback: (window: Window) => void): void
      removeListener(callback: (window: Window) => void): void
    }
    const onRemoved: {
      addListener(callback: (windowId: number) => void): void
      removeListener(callback: (windowId: number) => void): void
    }
    const onFocusChanged: {
      addListener(callback: (windowId: number) => void): void
      removeListener(callback: (windowId: number) => void): void
    }
    const onBoundsChanged: {
      addListener(callback: (window: Window) => void): void
      removeListener(callback: (window: Window) => void): void
    }
  }

  namespace tabs {
    interface Tab {
      id?: number
      index: number
      windowId: number
      incognito?: boolean
      active: boolean
      pinned: boolean
      discarded?: boolean
      audible?: boolean
      mutedInfo?: { muted: boolean }
      groupId: number
      title?: string
      url?: string
      pendingUrl?: string
      favIconUrl?: string
      status?: string
      lastAccessed?: number
    }

    function query(queryInfo: {
      currentWindow?: boolean
      windowId?: number
      active?: boolean
      pinned?: boolean
      groupId?: number
    }): Promise<Tab[]>

    function create(createProperties: {
      url?: string
      active?: boolean
      pinned?: boolean
      windowId?: number
      index?: number
    }): Promise<Tab>

    function update(
      tabId: number,
      updateProperties: { active?: boolean; pinned?: boolean; url?: string; muted?: boolean }
    ): Promise<Tab>

    function remove(tabIds: number | number[]): Promise<void>

    function move(
      tabIds: number | number[],
      moveProperties: { index: number; windowId?: number }
    ): Promise<Tab | Tab[]>

    function duplicate(tabId: number): Promise<Tab | undefined>

    function group(options: {
      tabIds: number | number[]
      groupId?: number
      createProperties?: { windowId?: number }
    }): Promise<number>

    function ungroup(tabIds: number | number[]): Promise<void>

    function discard(tabId?: number): Promise<Tab | undefined>

    function captureVisibleTab(
      windowId?: number,
      options?: { format?: 'jpeg' | 'png'; quality?: number }
    ): Promise<string>

    const onCreated: {
      addListener(callback: (tab: Tab) => void): void
      removeListener(callback: (tab: Tab) => void): void
    }
    const onRemoved: {
      addListener(
        callback: (tabId: number, removeInfo: { windowId: number; isWindowClosing: boolean }) => void
      ): void
      removeListener(
        callback: (tabId: number, removeInfo: { windowId: number; isWindowClosing: boolean }) => void
      ): void
    }
    const onUpdated: {
      addListener(callback: (tabId: number, changeInfo: Record<string, unknown>, tab: Tab) => void): void
      removeListener(callback: (tabId: number, changeInfo: Record<string, unknown>, tab: Tab) => void): void
    }
    const onActivated: {
      addListener(callback: (activeInfo: { tabId: number; windowId: number }) => void): void
      removeListener(callback: (activeInfo: { tabId: number; windowId: number }) => void): void
    }
    const onMoved: {
      addListener(callback: (tabId: number) => void): void
      removeListener(callback: (tabId: number) => void): void
    }
    const onAttached: {
      addListener(callback: (tabId: number) => void): void
      removeListener(callback: (tabId: number) => void): void
    }
    const onDetached: {
      addListener(callback: (tabId: number) => void): void
      removeListener(callback: (tabId: number) => void): void
    }
  }

  namespace tabGroups {
    type ColorEnum =
      | 'grey'
      | 'blue'
      | 'red'
      | 'yellow'
      | 'green'
      | 'pink'
      | 'purple'
      | 'cyan'
      | 'orange'

    interface TabGroup {
      id: number
      windowId: number
      title?: string
      color: ColorEnum
      collapsed: boolean
    }

    const TAB_GROUP_ID_NONE: number

    function query(queryInfo: { windowId?: number }): Promise<TabGroup[]>

    function update(
      groupId: number,
      updateProperties: { title?: string; color?: ColorEnum; collapsed?: boolean }
    ): Promise<TabGroup>

    const onCreated: {
      addListener(callback: (group: TabGroup) => void): void
      removeListener(callback: (group: TabGroup) => void): void
    }
    const onRemoved: {
      addListener(callback: (group: TabGroup) => void): void
      removeListener(callback: (group: TabGroup) => void): void
    }
    const onUpdated: {
      addListener(callback: (group: TabGroup) => void): void
      removeListener(callback: (group: TabGroup) => void): void
    }
    const onMoved: {
      addListener(callback: (group: TabGroup) => void): void
      removeListener(callback: (group: TabGroup) => void): void
    }
  }

  namespace cookies {
    type SameSiteStatus = 'no_restriction' | 'lax' | 'strict' | 'unspecified'

    interface CookiePartitionKey {
      topLevelSite?: string
      hasCrossSiteAncestor?: boolean
    }

    interface Cookie {
      name: string
      value: string
      domain: string
      hostOnly: boolean
      path: string
      secure: boolean
      httpOnly: boolean
      sameSite: SameSiteStatus
      session: boolean
      expirationDate?: number
      storeId: string
      partitionKey?: CookiePartitionKey
    }

    interface SetDetails {
      url: string
      name?: string
      value?: string
      domain?: string
      path?: string
      secure?: boolean
      httpOnly?: boolean
      sameSite?: SameSiteStatus
      expirationDate?: number
      storeId?: string
      partitionKey?: CookiePartitionKey
    }

    interface CookieChangeInfo {
      removed: boolean
      cookie: Cookie
      cause: string
    }

    interface CookieStore {
      id: string
      tabIds: number[]
    }

    function getAllCookieStores(): Promise<CookieStore[]>

    function get(details: {
      url: string
      name: string
      storeId?: string
      partitionKey?: CookiePartitionKey
    }): Promise<Cookie | null>

    function getAll(details: {
      url?: string
      domain?: string
      storeId?: string
      session?: boolean
      partitionKey?: CookiePartitionKey
    }): Promise<Cookie[]>

    function set(details: SetDetails): Promise<Cookie | null>

    const onChanged: {
      addListener(callback: (changeInfo: CookieChangeInfo) => void): void
      removeListener(callback: (changeInfo: CookieChangeInfo) => void): void
    }
  }

  namespace storage {
    interface StorageArea {
      get<T = Record<string, unknown>>(keys?: string | string[] | null): Promise<T>
      set(items: Record<string, unknown>): Promise<void>
      remove(keys: string | string[]): Promise<void>
    }

    const local: StorageArea
    const session: StorageArea

    const onChanged: {
      addListener(
        callback: (
          changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
          areaName: string
        ) => void
      ): void
      removeListener(
        callback: (
          changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
          areaName: string
        ) => void
      ): void
    }
  }
}
