import { useEffect, useMemo, useState, type FormEvent, type JSX } from 'react'
import {
  AlertCircle,
  Bell,
  BookMarked,
  Camera,
  Check,
  Clipboard,
  Download,
  ExternalLink,
  Folder,
  FolderOpen,
  Globe,
  History,
  Keyboard,
  Loader2,
  MapPin,
  Maximize,
  Pause,
  Pencil,
  Play,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  Wrench,
  X,
  Zap
} from 'lucide-react'
import {
  AUTO_SUSPEND_OPTIONS,
  DEFAULT_BOOKMARK_FOLDER,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_NAME
} from '@shared/constants'
import type {
  BookmarkItem,
  BrowserHubTab,
  DownloadItemState,
  DownloadState,
  ManagedPermissionType
} from '@shared/types'
import { useBrowserStore } from '@renderer/store/useBrowserStore'
import { ToolsHubSection } from '@renderer/components/ToolsHubSection'

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('es', {
  dateStyle: 'medium',
  timeStyle: 'short'
})

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  )
  const value = bytes / 1024 ** exponent
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`
}

function extractHost(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    return parsed.host || rawUrl
  } catch {
    return rawUrl
  }
}

function getPermissionLabel(permission: ManagedPermissionType): string {
  switch (permission) {
    case 'media':
      return 'Cámara y micrófono'
    case 'geolocation':
      return 'Ubicación'
    case 'notifications':
      return 'Notificaciones'
    case 'clipboard-read':
      return 'Lectura del portapapeles'
    case 'fullscreen':
      return 'Pantalla completa'
  }
}

function PermissionSmallIcon({
  permission
}: {
  permission: ManagedPermissionType
}): JSX.Element {
  switch (permission) {
    case 'media':
      return <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'geolocation':
      return <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'notifications':
      return <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'clipboard-read':
      return <Clipboard className="h-4 w-4 shrink-0" aria-hidden="true" />
    case 'fullscreen':
      return <Maximize className="h-4 w-4 shrink-0" aria-hidden="true" />
  }
}

function getDownloadStatusLabel(download: DownloadItemState): {
  label: string
  badgeClass: string
} {
  if (download.state === 'progressing' && download.isPaused) {
    return {
      label: 'Pausada',
      badgeClass:
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-500/35'
    }
  }

  const map: Record<DownloadState, { label: string; badgeClass: string }> = {
    progressing: {
      label: 'Descargando',
      badgeClass:
        'bg-[#eff4ff] text-[#1d4ed8] border-[#cfe0fc] dark:bg-[#2563eb]/20 dark:text-[#93c5fd] dark:border-[#3b82f6]/40'
    },
    completed: {
      label: 'Completada',
      badgeClass:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-500/35'
    },
    cancelled: {
      label: 'Cancelada',
      badgeClass:
        'bg-[#f1f4f9] text-[#64748b] border-[#e2e5ec] dark:bg-[#252b3b] dark:text-[#94a3b8] dark:border-[#323a4d]'
    },
    interrupted: {
      label: 'Interrumpida',
      badgeClass:
        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/35 dark:text-rose-300 dark:border-rose-500/35'
    }
  }

  return map[download.state]
}

interface SiteFaviconProps {
  favicon: string | null
}

function SiteFavicon({ favicon }: SiteFaviconProps): JSX.Element {
  const [failed, setFailed] = useState<boolean>(false)

  if (favicon && !failed) {
    return (
      <img
        src={favicon}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-4 w-4 shrink-0 rounded-xs object-contain"
      />
    )
  }

  return (
    <Globe
      className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]"
      aria-hidden="true"
    />
  )
}

interface ShortcutCategory {
  title: string
  items: { keys: string[]; description: string }[]
}

const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  {
    title: 'Pestañas',
    items: [
      { keys: ['Ctrl', 'T'], description: 'Abrir una nueva pestaña' },
      { keys: ['Ctrl', 'W'], description: 'Cerrar la pestaña actual' },
      { keys: ['Ctrl', 'Shift', 'T'], description: 'Reabrir la última pestaña cerrada' },
      {
        keys: ['Ctrl', 'Tab'],
        description:
          'Toque rápido: volver a la última pestaña. Mantener Ctrl: abrir selector visual'
      },
      {
        keys: ['Ctrl', 'Shift', 'Tab'],
        description: 'Retroceder en el selector visual de pestañas recientes'
      },
      { keys: ['Ctrl', '1..9'], description: 'Saltar directamente a las pestañas 1 a 9' }
    ]
  },
  {
    title: 'Navegación e interfaz',
    items: [
      { keys: ['Ctrl', 'L'], description: 'Enfocar y seleccionar la barra de direcciones' },
      { keys: ['Ctrl', 'R'], description: 'Recargar la página actual (también F5)' },
      { keys: ['Alt', '←'], description: 'Volver a la página anterior' },
      { keys: ['Alt', '→'], description: 'Avanzar a la página siguiente' },
      { keys: ['Ctrl', 'B'], description: 'Mostrar u ocultar la barra lateral' },
      { keys: ['Ctrl', 'K'], description: 'Abrir la paleta de comandos rápida' },
      {
        keys: ['Ctrl', 'Shift', 'A'],
        description: 'Abrir o cerrar el panel lateral de IA / productividad'
      },
      {
        keys: ['F12'],
        description: 'Abrir o cerrar Inspector y DevTools (también Ctrl+Shift+I)'
      },
      {
        keys: ['Ctrl', 'Shift', 'J'],
        description: 'Abrir Consola de desarrollo de la página actual'
      }
    ]
  },
  {
    title: 'Biblioteca y centro del navegador',
    items: [
      { keys: ['Ctrl', 'H'], description: 'Abrir el historial de navegación' },
      { keys: ['Ctrl', 'D'], description: 'Añadir o quitar la página actual de favoritos' },
      { keys: ['Ctrl', 'Shift', 'O'], description: 'Abrir el administrador de favoritos' },
      { keys: ['Ctrl', 'J'], description: 'Abrir el gestor de descargas' }
    ]
  }
]

const HUB_TABS: { id: BrowserHubTab; label: string }[] = [
  { id: 'history', label: 'Historial' },
  { id: 'bookmarks', label: 'Favoritos' },
  { id: 'tools', label: 'Herramientas' },
  { id: 'downloads', label: 'Descargas' },
  { id: 'permissions', label: 'Permisos' },
  { id: 'performance', label: 'Rendimiento' },
  { id: 'shortcuts', label: 'Atajos' }
]

export function BrowserHubModal(): JSX.Element | null {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isHubModalOpen = useBrowserStore((state) => state.isHubModalOpen)
  const hubActiveTab = useBrowserStore((state) => state.hubActiveTab)
  const historyEntries = useBrowserStore((state) => state.historyEntries)
  const isLoadingHistory = useBrowserStore((state) => state.isLoadingHistory)
  const hubActionError = useBrowserStore((state) => state.hubActionError)

  const closeHubModal = useBrowserStore((state) => state.closeHubModal)
  const setHubActiveTab = useBrowserStore((state) => state.setHubActiveTab)
  const loadHistory = useBrowserStore((state) => state.loadHistory)
  const deleteHistoryEntry = useBrowserStore((state) => state.deleteHistoryEntry)
  const clearHistory = useBrowserStore((state) => state.clearHistory)
  const createTab = useBrowserStore((state) => state.createTab)
  const addBookmark = useBrowserStore((state) => state.addBookmark)
  const updateBookmark = useBrowserStore((state) => state.updateBookmark)
  const removeBookmark = useBrowserStore((state) => state.removeBookmark)
  const pauseDownload = useBrowserStore((state) => state.pauseDownload)
  const resumeDownload = useBrowserStore((state) => state.resumeDownload)
  const cancelDownload = useBrowserStore((state) => state.cancelDownload)
  const openDownloadFile = useBrowserStore((state) => state.openDownloadFile)
  const showDownloadInFolder = useBrowserStore(
    (state) => state.showDownloadInFolder
  )
  const clearCompletedDownloads = useBrowserStore(
    (state) => state.clearCompletedDownloads
  )
  const setPermissionRule = useBrowserStore((state) => state.setPermissionRule)
  const removePermissionRule = useBrowserStore(
    (state) => state.removePermissionRule
  )
  const suspendInactiveTabs = useBrowserStore((state) => state.suspendInactiveTabs)
  const setAutoSuspendMinutes = useBrowserStore((state) => state.setAutoSuspendMinutes)
  const getCacheSize = useBrowserStore((state) => state.getCacheSize)
  const clearBrowsingData = useBrowserStore((state) => state.clearBrowsingData)
  const exportFullBackup = useBrowserStore((state) => state.exportFullBackup)
  const importFullBackup = useBrowserStore((state) => state.importFullBackup)
  const clearHubActionError = useBrowserStore((state) => state.clearHubActionError)

  const [lastSuspendMessage, setLastSuspendMessage] = useState<string | null>(null)
  const [backupMessage, setBackupMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  )
  const [isBusyBackup, setIsBusyBackup] = useState<boolean>(false)
  const [cacheSizeBytes, setCacheSizeBytes] = useState<number | null>(null)
  const [clearCacheChecked, setClearCacheChecked] = useState<boolean>(true)
  const [clearCookiesChecked, setClearCookiesChecked] = useState<boolean>(false)
  const [clearSiteStorageChecked, setClearSiteStorageChecked] = useState<boolean>(false)
  const [clearHistoryChecked, setClearHistoryChecked] = useState<boolean>(false)
  const [isClearingData, setIsClearingData] = useState<boolean>(false)
  const [lastClearMessage, setLastClearMessage] = useState<string | null>(null)

  // Estado local de Historial
  const [historyQuery, setHistoryQuery] = useState<string>('')
  const [confirmClearHistory, setConfirmClearHistory] = useState<boolean>(false)

  // Estado local de Favoritos
  const [bookmarkQuery, setBookmarkQuery] = useState<string>('')
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL')
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null)
  const [editBookmarkTitle, setEditBookmarkTitle] = useState<string>('')
  const [editBookmarkFolder, setEditBookmarkFolder] = useState<string>(
    DEFAULT_BOOKMARK_FOLDER
  )

  const activeProfileName = snapshot?.activeProfile.name ?? DEFAULT_PROFILE_NAME
  const activeProfileAccent =
    snapshot?.activeProfile.accentColor ?? DEFAULT_PROFILE_ACCENT
  const bookmarks = snapshot?.bookmarks ?? []
  const downloads = snapshot?.downloads ?? []
  const permissions = snapshot?.permissions ?? []
  const activeTab =
    snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null

  useEffect(() => {
    if (!isHubModalOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void closeHubModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isHubModalOpen, closeHubModal])

  // Búsqueda en tiempo real con debounce ligero para el historial
  useEffect(() => {
    if (!isHubModalOpen || hubActiveTab !== 'history') return
    const timer = window.setTimeout(() => {
      void loadHistory(historyQuery)
    }, 160)
    return () => {
      window.clearTimeout(timer)
    }
  }, [isHubModalOpen, hubActiveTab, historyQuery, loadHistory])

  // Consultar el tamaño actual de la caché al abrir la pestaña Rendimiento
  useEffect(() => {
    if (!isHubModalOpen || hubActiveTab !== 'performance') return
    let active = true
    void getCacheSize().then((bytes) => {
      if (active) setCacheSizeBytes(bytes)
    })
    return () => {
      active = false
    }
  }, [isHubModalOpen, hubActiveTab, getCacheSize])

  const bookmarkFolders = useMemo(() => {
    const folderSet = new Set<string>()
    for (const item of bookmarks) {
      if (item.folder.trim()) {
        folderSet.add(item.folder.trim())
      }
    }
    return Array.from(folderSet).sort((a, b) => a.localeCompare(b, 'es'))
  }, [bookmarks])

  const filteredBookmarks = useMemo(() => {
    const q = bookmarkQuery.trim().toLowerCase()
    return bookmarks.filter((item) => {
      if (selectedFolder !== 'ALL' && item.folder !== selectedFolder) {
        return false
      }
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.folder.toLowerCase().includes(q)
      )
    })
  }, [bookmarks, selectedFolder, bookmarkQuery])

  if (!isHubModalOpen) {
    return null
  }

  const canSaveActivePage = Boolean(
    activeTab &&
      !activeTab.isInternal &&
      activeTab.url &&
      !bookmarks.some((b) => b.url === activeTab.url)
  )

  const activeDownloadsCount = downloads.filter(
    (d) => d.state === 'progressing'
  ).length
  const hasClearableDownloads = downloads.some((d) => d.state !== 'progressing')

  const handleOpenInNewTab = async (url: string): Promise<void> => {
    await createTab(url)
    await closeHubModal()
  }

  const handleSaveCurrentPage = async (): Promise<void> => {
    if (!activeTab || activeTab.isInternal) return
    await addBookmark({
      title: activeTab.title.trim() || activeTab.url,
      url: activeTab.url,
      favicon: activeTab.favicon,
      folder:
        selectedFolder !== 'ALL' ? selectedFolder : DEFAULT_BOOKMARK_FOLDER
    })
  }

  const startEditingBookmark = (bookmark: BookmarkItem): void => {
    setEditingBookmarkId(bookmark.id)
    setEditBookmarkTitle(bookmark.title)
    setEditBookmarkFolder(bookmark.folder || DEFAULT_BOOKMARK_FOLDER)
  }

  const handleSaveBookmarkEdit = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    if (!editingBookmarkId) return
    const trimmedTitle = editBookmarkTitle.trim()
    if (!trimmedTitle) return

    const result = await updateBookmark({
      bookmarkId: editingBookmarkId,
      title: trimmedTitle,
      folder: editBookmarkFolder.trim() || DEFAULT_BOOKMARK_FOLDER
    })
    if (result.ok) {
      setEditingBookmarkId(null)
    }
  }

  const renderTabIcon = (tabId: BrowserHubTab): JSX.Element => {
    switch (tabId) {
      case 'history':
        return <History className="h-3.5 w-3.5" aria-hidden="true" />
      case 'bookmarks':
        return <Star className="h-3.5 w-3.5" aria-hidden="true" />
      case 'tools':
        return <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
      case 'downloads':
        return <Download className="h-3.5 w-3.5" aria-hidden="true" />
      case 'permissions':
        return <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      case 'performance':
        return <Zap className="h-3.5 w-3.5" aria-hidden="true" />
      case 'shortcuts':
        return <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
    }
  }

  const getTabBadge = (tabId: BrowserHubTab): number | null => {
    if (tabId === 'bookmarks' && bookmarks.length > 0) return bookmarks.length
    if (tabId === 'tools' && (snapshot?.tools.items.length ?? 0) > 0) {
      return snapshot?.tools.items.length ?? null
    }
    if (tabId === 'downloads' && activeDownloadsCount > 0) {
      return activeDownloadsCount
    }
    if (tabId === 'permissions' && permissions.length > 0) {
      return permissions.length
    }
    if (tabId === 'performance' && (snapshot?.memoryStats.suspendedCount ?? 0) > 0) {
      return snapshot?.memoryStats.suspendedCount ?? null
    }
    return null
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="browser-hub-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          void closeHubModal()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
    >
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#e2e5ec] bg-[#ffffff] text-[#111827] shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)] dark:border-[#2a303d] dark:bg-[#161922] dark:text-[#f3f4f6] dark:shadow-[0_24px_64px_-20px_rgba(0,0,0,0.7)]">
        {/* Cabecera */}
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-4 border-b border-[#e2e5ec] bg-[#f8f9fb] px-6 py-4 dark:border-[#2a303d] dark:bg-[#111318]">
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
            >
              <BookMarked className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="browser-hub-title"
                  className="text-base font-semibold tracking-tight text-[#111827] dark:text-[#f3f4f6]"
                >
                  Centro del navegador
                </h2>
                <span
                  title={`Datos pertenecientes al perfil ${activeProfileName}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e5ec] bg-[#ffffff] px-2.5 py-0.5 text-[11px] font-medium text-[#334155] dark:border-[#2a303d] dark:bg-[#1c212d] dark:text-[#cbd5e1]"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: activeProfileAccent }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span>{activeProfileName}</span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#64748b] dark:text-[#94a3b8]">
                Historial, favoritos, herramientas, descargas y permisos se almacenan de forma independiente en cada perfil.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void closeHubModal()}
            aria-label="Cerrar centro del navegador"
            title="Cerrar (Escape)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pestañas de navegación */}
        <div
          role="tablist"
          aria-label="Secciones del centro del navegador"
          className="flex shrink-0 flex-wrap items-center gap-1 border-b border-[#e2e5ec] bg-[#ffffff] px-6 pt-1.5 dark:border-[#2a303d] dark:bg-[#161922]"
        >
          {HUB_TABS.map((tab) => {
            const isSelected = hubActiveTab === tab.id
            const badge = getTabBadge(tab.id)
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setHubActiveTab(tab.id)}
                className={[
                  'relative inline-flex shrink-0 items-center gap-2 px-3 py-2.5 text-xs font-semibold transition-colors',
                  isSelected
                    ? 'text-[#2563eb] dark:text-[#60a5fa]'
                    : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
                ].join(' ')}
              >
                {renderTabIcon(tab.id)}
                <span>{tab.label}</span>
                {badge !== null && (
                  <span
                    className={[
                      'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                      tab.id === 'downloads'
                        ? 'bg-[#2563eb] text-white dark:bg-[#3b82f6]'
                        : 'bg-[#f1f4f9] text-[#475569] dark:bg-[#252b3b] dark:text-[#cbd5e1]'
                    ].join(' ')}
                  >
                    {badge}
                  </span>
                )}
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1 bottom-0 left-1 h-0.5 rounded-full bg-[#2563eb] dark:bg-[#3b82f6]"
                  />
                )}
              </button>
            )
          })}
        </div>

        {/* Error global de acciones del hub */}
        {hubActionError && (
          <div
            role="alert"
            className="mx-6 mt-4 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-medium">{hubActionError}</span>
            </div>
            <button
              type="button"
              onClick={clearHubActionError}
              aria-label="Cerrar mensaje de error"
              className="rounded p-0.5 text-rose-600 transition-colors hover:bg-rose-200/70 dark:text-rose-300 dark:hover:bg-rose-900/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Contenido principal */}
        <div className="nexo-scrollbar min-h-0 flex-1 overflow-y-auto p-6">
          {/* 1. HISTORIAL */}
          {hubActiveTab === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748b] dark:text-[#94a3b8]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={historyQuery}
                    onChange={(event) => setHistoryQuery(event.target.value)}
                    placeholder="Buscar por título o dirección web..."
                    aria-label="Buscar en el historial"
                    className="h-9 w-full rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] pr-8 pl-9 text-xs text-[#111827] placeholder-[#94a3b8] outline-none transition-all focus:border-[#2563eb] focus:bg-[#ffffff] focus:ring-2 focus:ring-[#2563eb]/20 dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6] dark:focus:ring-[#3b82f6]/25"
                  />
                  {historyQuery && (
                    <button
                      type="button"
                      onClick={() => setHistoryQuery('')}
                      aria-label="Limpiar búsqueda de historial"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#64748b] hover:bg-[#e2e5ec] dark:text-[#94a3b8] dark:hover:bg-[#2a3140]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {confirmClearHistory ? (
                  <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs dark:border-rose-500/35 dark:bg-rose-950/35">
                    <span className="font-medium text-rose-700 dark:text-rose-200">
                      ¿Borrar todo el historial?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearHistory(false)
                        void clearHistory()
                      }}
                      className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                    >
                      Borrar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(false)}
                      className="rounded-md border border-[#e2e5ec] bg-[#ffffff] px-2 py-1 text-xs font-medium text-[#334155] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1]"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={historyEntries.length === 0}
                    onClick={() => setConfirmClearHistory(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2a303d] dark:bg-[#1e2330] dark:text-rose-400 dark:hover:border-rose-500/35 dark:hover:bg-rose-950/35"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Borrar historial</span>
                  </button>
                )}
              </div>

              {isLoadingHistory ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#64748b] dark:text-[#94a3b8]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#2563eb] dark:text-[#3b82f6]" />
                  <span>Cargando historial...</span>
                </div>
              ) : historyEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-6 py-12 text-center dark:border-[#2d3444] dark:bg-[#131620]">
                  <History
                    className="mx-auto mb-2.5 h-8 w-8 text-[#94a3b8] dark:text-[#64748b]"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                    {historyQuery.trim()
                      ? 'Sin resultados en el historial'
                      : 'Tu historial está vacío'}
                  </h3>
                  <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
                    {historyQuery.trim()
                      ? 'Prueba con otro término de búsqueda.'
                      : 'Las páginas que visites en este perfil aparecerán aquí ordenadas por fecha.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#e2e5ec] overflow-hidden rounded-xl border border-[#e2e5ec] bg-[#ffffff] dark:divide-[#2a303d] dark:border-[#2a303d] dark:bg-[#1b202b]">
                  {historyEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="group flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#f8f9fb] dark:hover:bg-[#222836]"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenInNewTab(entry.url)}
                        title={`Abrir ${entry.url} en una nueva pestaña`}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <SiteFavicon favicon={entry.favicon} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-[#111827] dark:text-[#f3f4f6]">
                            {entry.title.trim() || entry.url}
                          </div>
                          <div className="truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                            {entry.url}
                          </div>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-3 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                        <span className="hidden sm:inline">
                          {DATE_TIME_FORMATTER.format(new Date(entry.visitedAt))}
                        </span>
                        <span
                          title={
                            entry.visitCount === 1
                              ? '1 visita registrada'
                              : `${entry.visitCount} visitas registradas`
                          }
                          className="rounded-md bg-[#f1f4f9] px-1.5 py-0.5 text-[10px] font-semibold text-[#475569] dark:bg-[#272e3e] dark:text-[#cbd5e1]"
                        >
                          {entry.visitCount}{' '}
                          {entry.visitCount === 1 ? 'visita' : 'visitas'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void deleteHistoryEntry(entry.id)}
                          aria-label={`Eliminar ${entry.title || entry.url} del historial`}
                          title="Eliminar entrada"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#64748b] opacity-60 transition-colors hover:bg-rose-50 hover:text-rose-600 hover:opacity-100 dark:text-[#94a3b8] dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. FAVORITOS */}
          {hubActiveTab === 'bookmarks' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748b] dark:text-[#94a3b8]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={bookmarkQuery}
                    onChange={(event) => setBookmarkQuery(event.target.value)}
                    placeholder="Buscar favoritos por título, URL o carpeta..."
                    aria-label="Buscar en favoritos"
                    className="h-9 w-full rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] pr-8 pl-9 text-xs text-[#111827] placeholder-[#94a3b8] outline-none transition-all focus:border-[#2563eb] focus:bg-[#ffffff] focus:ring-2 focus:ring-[#2563eb]/20 dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6] dark:focus:ring-[#3b82f6]/25"
                  />
                  {bookmarkQuery && (
                    <button
                      type="button"
                      onClick={() => setBookmarkQuery('')}
                      aria-label="Limpiar búsqueda de favoritos"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#64748b] hover:bg-[#e2e5ec] dark:text-[#94a3b8] dark:hover:bg-[#2a3140]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {canSaveActivePage && (
                  <button
                    type="button"
                    onClick={() => void handleSaveCurrentPage()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                  >
                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Guardar página actual</span>
                  </button>
                )}
              </div>

              {/* Filtro de carpetas */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedFolder('ALL')}
                  aria-pressed={selectedFolder === 'ALL'}
                  className={[
                    'inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                    selectedFolder === 'ALL'
                      ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                      : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#94a3b8] dark:hover:bg-[#242a38]'
                  ].join(' ')}
                >
                  <span>Todas ({bookmarks.length})</span>
                </button>

                {bookmarkFolders.map((folder) => {
                  const count = bookmarks.filter((b) => b.folder === folder).length
                  const isSelected = selectedFolder === folder
                  return (
                    <button
                      key={folder}
                      type="button"
                      onClick={() => setSelectedFolder(folder)}
                      aria-pressed={isSelected}
                      className={[
                        'inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                        isSelected
                          ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                          : 'border-[#e2e5ec] bg-[#ffffff] text-[#475569] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#1c212c] dark:text-[#94a3b8] dark:hover:bg-[#242a38]'
                      ].join(' ')}
                    >
                      <Folder className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {folder} ({count})
                      </span>
                    </button>
                  )
                })}
              </div>

              {filteredBookmarks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-6 py-12 text-center dark:border-[#2d3444] dark:bg-[#131620]">
                  <Star
                    className="mx-auto mb-2.5 h-8 w-8 text-[#94a3b8] dark:text-[#64748b]"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                    {bookmarkQuery.trim()
                      ? 'No se encontraron favoritos'
                      : 'Todavía no hay favoritos guardados'}
                  </h3>
                  <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
                    {bookmarkQuery.trim()
                      ? 'Prueba ajustando el texto de búsqueda o la carpeta.'
                      : 'Pulsa la estrella en la barra de direcciones o Ctrl+D para guardar cualquier sitio web.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredBookmarks.map((bookmark) => {
                    const isEditing = editingBookmarkId === bookmark.id

                    return (
                      <div
                        key={bookmark.id}
                        className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-3 transition-colors hover:border-[#cfd6e4] dark:border-[#2a303d] dark:bg-[#1b202b] dark:hover:border-[#384154]"
                      >
                        {isEditing ? (
                          <form
                            onSubmit={(event) => void handleSaveBookmarkEdit(event)}
                            className="space-y-2.5"
                          >
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                value={editBookmarkTitle}
                                onChange={(event) =>
                                  setEditBookmarkTitle(event.target.value)
                                }
                                placeholder="Título del favorito"
                                aria-label="Título del favorito"
                                autoFocus
                                className="h-8 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-2.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2a303d] dark:bg-[#141720] dark:text-[#f3f4f6] dark:focus:border-[#3b82f6]"
                              />
                              <input
                                type="text"
                                list="nexo-bookmark-folders"
                                value={editBookmarkFolder}
                                onChange={(event) =>
                                  setEditBookmarkFolder(event.target.value)
                                }
                                placeholder="Carpeta"
                                aria-label="Carpeta del favorito"
                                className="h-8 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-2.5 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2a303d] dark:bg-[#141720] dark:text-[#f3f4f6] dark:focus:border-[#3b82f6]"
                              />
                              <datalist id="nexo-bookmark-folders">
                                <option value={DEFAULT_BOOKMARK_FOLDER} />
                                {bookmarkFolders.map((folder) => (
                                  <option key={folder} value={folder} />
                                ))}
                              </datalist>
                            </div>

                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingBookmarkId(null)}
                                className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#64748b] hover:bg-[#edf0f5] dark:text-[#94a3b8] dark:hover:bg-[#272e3e]"
                              >
                                Cancelar
                              </button>
                              <button
                                type="submit"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#2563eb] px-3 py-1 text-xs font-medium text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Guardar</span>
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => void handleOpenInNewTab(bookmark.url)}
                              title={`Abrir ${bookmark.url} en una nueva pestaña`}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <SiteFavicon favicon={bookmark.favicon} />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-[13px] font-medium text-[#111827] dark:text-[#f3f4f6]">
                                    {bookmark.title}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-md bg-[#f1f4f9] px-1.5 py-0.5 text-[10px] font-medium text-[#475569] dark:bg-[#252b3b] dark:text-[#cbd5e1]">
                                    <Folder className="h-2.5 w-2.5" aria-hidden="true" />
                                    {bookmark.folder}
                                  </span>
                                </div>
                                <div className="truncate text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                                  {bookmark.url}
                                </div>
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditingBookmark(bookmark)}
                                aria-label={`Editar favorito ${bookmark.title}`}
                                title="Editar título y carpeta"
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#edf0f5] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#283042] dark:hover:text-[#f3f4f6]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void removeBookmark(bookmark.id)}
                                aria-label={`Eliminar favorito ${bookmark.title}`}
                                title="Eliminar favorito"
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-[#94a3b8] dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2B. HERRAMIENTAS */}
          {hubActiveTab === 'tools' && <ToolsHubSection />}

          {/* 3. DESCARGAS */}
          {hubActiveTab === 'downloads' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#64748b] dark:text-[#94a3b8]">
                  {downloads.length === 0
                    ? 'No hay descargas registradas en este perfil.'
                    : `${downloads.length} ${downloads.length === 1 ? 'descarga registrada' : 'descargas registradas'}`}
                </p>

                <button
                  type="button"
                  disabled={!hasClearableDownloads}
                  onClick={() => void clearCompletedDownloads()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-[#334155] transition-colors hover:bg-[#f5f6f8] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2a303d] dark:bg-[#1e2330] dark:text-[#cbd5e1] dark:hover:bg-[#262d3d]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Limpiar completadas</span>
                </button>
              </div>

              {downloads.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-6 py-12 text-center dark:border-[#2d3444] dark:bg-[#131620]">
                  <Download
                    className="mx-auto mb-2.5 h-8 w-8 text-[#94a3b8] dark:text-[#64748b]"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                    Sin descargas recientes
                  </h3>
                  <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
                    Los archivos que descargues aparecerán aquí con su progreso y acceso rápido a su carpeta.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {downloads.map((download) => {
                    const statusInfo = getDownloadStatusLabel(download)
                    const progressPercent =
                      download.totalBytes > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (download.receivedBytes / download.totalBytes) * 100
                            )
                          )
                        : null

                    return (
                      <article
                        key={download.id}
                        className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="truncate text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                                {download.fileName}
                              </h3>
                              <span
                                className={[
                                  'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                  statusInfo.badgeClass
                                ].join(' ')}
                              >
                                {statusInfo.label}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                              <span>
                                {download.totalBytes > 0
                                  ? `${formatBytes(download.receivedBytes)} / ${formatBytes(download.totalBytes)}`
                                  : formatBytes(download.receivedBytes)}
                                {progressPercent !== null &&
                                  download.state === 'progressing' &&
                                  ` (${progressPercent}%)`}
                              </span>
                              <span className="truncate max-w-md" title={download.url}>
                                {extractHost(download.url)}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {download.state === 'progressing' && (
                              <>
                                {download.isPaused ? (
                                  <button
                                    type="button"
                                    onClick={() => void resumeDownload(download.id)}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563eb] px-2.5 text-xs font-medium text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                                  >
                                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Reanudar</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void pauseDownload(download.id)}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-2.5 text-xs font-medium text-[#334155] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]"
                                  >
                                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Pausar</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => void cancelDownload(download.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/60"
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Cancelar</span>
                                </button>
                              </>
                            )}

                            {download.state === 'completed' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void openDownloadFile(download.id)}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 text-xs font-medium text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                                >
                                  <ExternalLink
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Abrir archivo</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void showDownloadInFolder(download.id)
                                  }
                                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs font-medium text-[#334155] hover:bg-[#f5f6f8] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]"
                                >
                                  <FolderOpen
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Mostrar en carpeta</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {download.state === 'progressing' && (
                          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#e8edf6] dark:bg-[#262e3e]">
                            {progressPercent !== null ? (
                              <div
                                style={{ width: `${progressPercent}%` }}
                                className={[
                                  'h-full rounded-full transition-all duration-200',
                                  download.isPaused
                                    ? 'bg-amber-500'
                                    : 'bg-[#2563eb] dark:bg-[#3b82f6]'
                                ].join(' ')}
                              />
                            ) : (
                              <div className="h-full w-1/3 animate-pulse rounded-full bg-[#2563eb] dark:bg-[#3b82f6]" />
                            )}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. PERMISOS */}
          {hubActiveTab === 'permissions' && (
            <div className="space-y-4">
              {permissions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#d8dee9] bg-[#f8f9fb] px-6 py-12 text-center dark:border-[#2d3444] dark:bg-[#131620]">
                  <ShieldCheck
                    className="mx-auto mb-2.5 h-8 w-8 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                    No hay reglas de permisos guardadas todavía
                  </h3>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-[#64748b] dark:text-[#94a3b8]">
                    Los sitios web solicitarán tu confirmación antes de acceder a la cámara, micrófono, ubicación, notificaciones, portapapeles o pantalla completa. Las decisiones que recuerdes aparecerán aquí.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#e2e5ec] overflow-hidden rounded-xl border border-[#e2e5ec] bg-[#ffffff] dark:divide-[#2a303d] dark:border-[#2a303d] dark:bg-[#1b202b]">
                  {permissions.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1f4f9] text-[#475569] dark:bg-[#252b3b] dark:text-[#cbd5e1]">
                          <PermissionSmallIcon permission={rule.permission} />
                        </div>

                        <div className="min-w-0">
                          <div
                            title={rule.origin}
                            className="truncate text-[13px] font-semibold text-[#111827] dark:text-[#f3f4f6]"
                          >
                            {extractHost(rule.origin)}
                          </div>
                          <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                            {getPermissionLabel(rule.permission)}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <div
                          role="group"
                          aria-label={`Decisión para ${getPermissionLabel(rule.permission)} en ${extractHost(rule.origin)}`}
                          className="inline-flex rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] p-0.5 dark:border-[#2a303d] dark:bg-[#141720]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              void setPermissionRule({
                                origin: rule.origin,
                                permission: rule.permission,
                                decision: 'allow'
                              })
                            }
                            aria-pressed={rule.decision === 'allow'}
                            className={[
                              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                              rule.decision === 'allow'
                                ? 'bg-emerald-600 text-white'
                                : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
                            ].join(' ')}
                          >
                            Permitir
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void setPermissionRule({
                                origin: rule.origin,
                                permission: rule.permission,
                                decision: 'deny'
                              })
                            }
                            aria-pressed={rule.decision === 'deny'}
                            className={[
                              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                              rule.decision === 'deny'
                                ? 'bg-rose-600 text-white'
                                : 'text-[#64748b] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:text-[#f3f4f6]'
                            ].join(' ')}
                          >
                            Bloquear
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => void removePermissionRule(rule.id)}
                          aria-label={`Eliminar regla de ${getPermissionLabel(rule.permission)} para ${extractHost(rule.origin)}`}
                          title="Eliminar regla"
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Eliminar regla</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. RENDIMIENTO Y AHORRO DE MEMORIA */}
          {hubActiveTab === 'performance' && snapshot && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                    Pestañas activas en RAM
                  </p>
                  <p className="mt-1 text-2xl font-bold text-[#111827] dark:text-[#f3f4f6]">
                    {snapshot.memoryStats.liveViewsCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                    Procesos WebContentsView cargados ahora
                  </p>
                </div>

                <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                    Pestañas suspendidas
                  </p>
                  <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {snapshot.memoryStats.suspendedCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                    Ahorrando memoria y listas para reactivar
                  </p>
                </div>

                <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                    Total en el perfil
                  </p>
                  <p className="mt-1 text-2xl font-bold text-[#111827] dark:text-[#f3f4f6]">
                    {snapshot.memoryStats.totalTabsCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                    Las pestañas fijadas o con audio no se suspenden
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                  Liberar memoria al instante
                </h3>
                <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
                  Suspende pestañas en segundo plano conservando su título, dirección y ubicación. Al hacer clic en cualquiera de ellas, se recargará automáticamente.
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await suspendInactiveTabs()
                      setLastSuspendMessage(
                        res.suspendedCount === 0
                          ? 'No había pestañas inactivas elegibles para suspender.'
                          : res.suspendedCount === 1
                            ? 'Se suspendió 1 pestaña inactiva.'
                            : `Se suspendieron ${res.suspendedCount} pestañas inactivas.`
                      )
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                  >
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Suspender todas las inactivas</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const res = await suspendInactiveTabs({ includeHiddenGroupsOnly: true })
                      setLastSuspendMessage(
                        res.suspendedCount === 0
                          ? 'No había pestañas activas en colecciones ocultas.'
                          : res.suspendedCount === 1
                            ? 'Se suspendió 1 pestaña de colecciones ocultas.'
                            : `Se suspendieron ${res.suspendedCount} pestañas de colecciones ocultas.`
                      )
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e5ec] bg-[#f8f9fb] px-3.5 py-2 text-xs font-medium text-[#334155] transition-colors hover:bg-[#edf0f5] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]"
                  >
                    <span>Suspender solo colecciones ocultas</span>
                  </button>
                </div>

                {lastSuspendMessage && (
                  <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {lastSuspendMessage}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                  Auto-suspensión automática (por perfil)
                </h3>
                <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
                  Suspende automáticamente las pestañas inactivas cuando pasen el tiempo seleccionado sin usarse.
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  {AUTO_SUSPEND_OPTIONS.map((minutes) => {
                    const isSelected = snapshot.memoryStats.autoSuspendMinutes === minutes
                    return (
                      <button
                        key={minutes}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => void setAutoSuspendMinutes(minutes)}
                        className={[
                          'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                          isSelected
                            ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                            : 'border-[#e2e5ec] bg-[#f8f9fb] text-[#475569] hover:bg-[#edf0f5] dark:border-[#2a303d] dark:bg-[#222733] dark:text-[#cbd5e1] dark:hover:bg-[#2a3140]'
                        ].join(' ')}
                      >
                        {minutes === 0 ? 'Desactivado' : `${minutes} minutos`}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Limpieza de caché y datos de navegación del perfil activo */}
              <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827] dark:text-[#f3f4f6]">
                      Borrar caché y datos de navegación
                    </h3>
                    <p className="mt-1 text-xs text-[#64748b] dark:text-[#94a3b8]">
                      Aplica únicamente al perfil activo ({activeProfileName}). Borrar solo la caché mantiene tus sesiones iniciadas intactas.
                    </p>
                  </div>

                  <span className="shrink-0 rounded-full border border-[#e2e5ec] bg-[#f8f9fb] px-2.5 py-1 text-[11px] font-semibold text-[#334155] dark:border-[#2a303d] dark:bg-[#141824] dark:text-[#cbd5e1]">
                    Caché actual: {cacheSizeBytes === null ? 'Calculando...' : formatBytes(cacheSizeBytes)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#e8ecf4] bg-[#f8f9fc] p-2.5 text-xs dark:border-[#262d3d] dark:bg-[#141824]">
                    <input
                      type="checkbox"
                      checked={clearCacheChecked}
                      onChange={(event) => setClearCacheChecked(event.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[#2563eb]"
                    />
                    <span>
                      <span className="block font-medium text-[#111827] dark:text-[#f3f4f6]">
                        Caché de imágenes y archivos
                      </span>
                      <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                        Libera espacio y fuerza recarga limpia de recursos web.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#e8ecf4] bg-[#f8f9fc] p-2.5 text-xs dark:border-[#262d3d] dark:bg-[#141824]">
                    <input
                      type="checkbox"
                      checked={clearCookiesChecked}
                      onChange={(event) => setClearCookiesChecked(event.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[#2563eb]"
                    />
                    <span>
                      <span className="block font-medium text-[#111827] dark:text-[#f3f4f6]">
                        Cookies y sesiones activas
                      </span>
                      <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                        Cerrará la sesión en la mayoría de los sitios web de este perfil.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#e8ecf4] bg-[#f8f9fc] p-2.5 text-xs dark:border-[#262d3d] dark:bg-[#141824]">
                    <input
                      type="checkbox"
                      checked={clearSiteStorageChecked}
                      onChange={(event) => setClearSiteStorageChecked(event.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[#2563eb]"
                    />
                    <span>
                      <span className="block font-medium text-[#111827] dark:text-[#f3f4f6]">
                        Almacenamiento local de sitios
                      </span>
                      <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                        Limpia localStorage, IndexedDB, CacheStorage y Service Workers.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#e8ecf4] bg-[#f8f9fc] p-2.5 text-xs dark:border-[#262d3d] dark:bg-[#141824]">
                    <input
                      type="checkbox"
                      checked={clearHistoryChecked}
                      onChange={(event) => setClearHistoryChecked(event.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[#2563eb]"
                    />
                    <span>
                      <span className="block font-medium text-[#111827] dark:text-[#f3f4f6]">
                        Historial de navegación
                      </span>
                      <span className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                        Elimina las páginas visitadas registradas en este perfil.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isClearingData}
                    onClick={async () => {
                      setIsClearingData(true)
                      setLastClearMessage(null)
                      try {
                        const res = await clearBrowsingData({
                          cache: true,
                          cookies: false,
                          siteStorage: false,
                          history: false
                        })
                        if (res.ok) {
                          const refreshed = await getCacheSize()
                          setCacheSizeBytes(refreshed)
                          setLastClearMessage(
                            `Caché borrada correctamente (${formatBytes(res.clearedCacheBytes)} liberados). Tus sesiones siguen intactas.`
                          )
                        }
                      } finally {
                        setIsClearingData(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Borrar solo caché ahora</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      isClearingData ||
                      (!clearCacheChecked &&
                        !clearCookiesChecked &&
                        !clearSiteStorageChecked &&
                        !clearHistoryChecked)
                    }
                    onClick={async () => {
                      setIsClearingData(true)
                      setLastClearMessage(null)
                      try {
                        const res = await clearBrowsingData({
                          cache: clearCacheChecked,
                          cookies: clearCookiesChecked,
                          siteStorage: clearSiteStorageChecked,
                          history: clearHistoryChecked
                        })
                        if (res.ok) {
                          const refreshed = await getCacheSize()
                          setCacheSizeBytes(refreshed)
                          const labels: string[] = []
                          if (clearCacheChecked) {
                            labels.push(`caché (${formatBytes(res.clearedCacheBytes)})`)
                          }
                          if (clearCookiesChecked) labels.push('cookies')
                          if (clearSiteStorageChecked) labels.push('almacenamiento local')
                          if (clearHistoryChecked) labels.push('historial')
                          setLastClearMessage(
                            `Datos borrados correctamente: ${labels.join(', ')}.`
                          )
                        }
                      } finally {
                        setIsClearingData(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/55"
                  >
                    <span>Limpiar seleccionados</span>
                  </button>
                </div>

                {lastClearMessage && (
                  <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {lastClearMessage}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                  Respaldo completo y sincronización con extensión Nexo (Chrome / Edge / Brave)
                </h3>
                <p className="mt-1 text-xs leading-5 text-[#64748b] dark:text-[#94a3b8]">
                  Exporta o importa en un solo archivo JSON todos tus espacios, colecciones visibles y ocultas, pestañas, herramientas y ajustes. El mismo archivo funciona en Nexo Desktop y en la extensión Nexo para Chrome, Edge o Brave.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusyBackup}
                    onClick={async () => {
                      setIsBusyBackup(true)
                      setBackupMessage(null)
                      try {
                        const res = await exportFullBackup()
                        if (res.ok) {
                          setBackupMessage({
                            kind: 'ok',
                            text: `Respaldo completo exportado (${res.workspacesCount ?? 0} espacios, ${res.hiddenCollectionsCount ?? 0} colecciones ocultas, ${res.toolsCount ?? 0} herramientas).`
                          })
                        } else if (!res.canceled) {
                          setBackupMessage({
                            kind: 'err',
                            text: res.error ?? 'No se pudo exportar el respaldo completo.'
                          })
                        }
                      } finally {
                        setIsBusyBackup(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Exportar respaldo completo (.json)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusyBackup}
                    onClick={async () => {
                      setIsBusyBackup(true)
                      setBackupMessage(null)
                      try {
                        const res = await importFullBackup()
                        if (res.ok) {
                          setBackupMessage({
                            kind: 'ok',
                            text: `Respaldo importado: ${res.workspacesCount ?? 0} espacios, ${res.groupsCount ?? 0} colecciones, ${res.tabsCount ?? 0} pestañas y ${res.importedToolsCount ?? 0} herramientas nuevas.`
                          })
                        } else if (!res.canceled) {
                          setBackupMessage({
                            kind: 'err',
                            text: res.error ?? 'No se pudo importar el respaldo completo.'
                          })
                        }
                      } finally {
                        setIsBusyBackup(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6dbe5] bg-[#f8f9fc] px-3.5 py-2 text-xs font-semibold text-[#334155] transition-colors hover:bg-[#eef2f7] disabled:opacity-60 dark:border-[#323a4d] dark:bg-[#141824] dark:text-[#e2e8f0] dark:hover:bg-[#222839]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Importar respaldo completo (.json)</span>
                  </button>
                </div>

                {backupMessage && (
                  <p
                    className={`mt-2.5 text-xs font-medium ${
                      backupMessage.kind === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {backupMessage.text}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 6. ATAJOS DE TECLADO */}
          {hubActiveTab === 'shortcuts' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {SHORTCUT_CATEGORIES.map((category) => (
                <section
                  key={category.title}
                  className="rounded-xl border border-[#e2e5ec] bg-[#ffffff] p-4 dark:border-[#2a303d] dark:bg-[#1b202b]"
                >
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">
                    {category.title}
                  </h3>
                  <div className="divide-y divide-[#e2e5ec]/70 dark:divide-[#2a303d]/70">
                    {category.items.map((item) => (
                      <div
                        key={item.keys.join('+')}
                        className="flex items-center justify-between gap-3 py-2 text-xs"
                      >
                        <span className="text-[#334155] dark:text-[#cbd5e1]">
                          {item.description}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {item.keys.map((key) => (
                            <kbd
                              key={key}
                              className="rounded-md border border-[#e2e5ec] bg-[#f8f9fb] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-[#111827] shadow-[0_1px_0_rgba(15,23,42,0.05)] dark:border-[#323a4d] dark:bg-[#141720] dark:text-[#f3f4f6] dark:shadow-none"
                            >
                              {key}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
