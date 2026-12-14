import { useRef, type ChangeEvent, type JSX } from 'react'
import {
  Download,
  History,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Upload,
  X
} from 'lucide-react'
import { countBackupTabs } from '../../services/fullBackup'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'

function formatSavedTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(new Date(timestamp))
  } catch {
    return new Date(timestamp).toLocaleString()
  }
}

export function BackupSessionModal(): JSX.Element | null {
  const isOpen = useNexoExtensionStore((s) => s.isBackupModalOpen)
  const setOpen = useNexoExtensionStore((s) => s.setBackupModalOpen)
  const persisted = useNexoExtensionStore((s) => s.persisted)
  const saveCurrentSessionBackupNow = useNexoExtensionStore((s) => s.saveCurrentSessionBackupNow)
  const restoreLastSessionBackup = useNexoExtensionStore((s) => s.restoreLastSessionBackup)
  const exportFullBackupJson = useNexoExtensionStore((s) => s.exportFullBackupJson)
  const importFullBackupJson = useNexoExtensionStore((s) => s.importFullBackupJson)
  const openStartupSettings = useNexoExtensionStore((s) => s.openStartupSettings)
  const openSiteDataSettings = useNexoExtensionStore((s) => s.openSiteDataSettings)
  const setAutoRestoreSessionOnStartup = useNexoExtensionStore(
    (s) => s.setAutoRestoreSessionOnStartup
  )
  const setKeepSessionsAcrossRestart = useNexoExtensionStore(
    (s) => s.setKeepSessionsAcrossRestart
  )
  const protectActiveSessionCookiesNow = useNexoExtensionStore(
    (s) => s.protectActiveSessionCookiesNow
  )

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  if (!isOpen) return null

  const backup = persisted.lastSessionBackup ?? null
  const backupTabCount = countBackupTabs(backup)

  const handleExportFull = (): void => {
    const json = exportFullBackupJson()
    const dateStamp = new Date().toISOString().slice(0, 10)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `nexo-respaldo-completo-${dateStamp}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const text = await file.text()
    await importFullBackupJson(text)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Respaldo y recuperación de sesión de Nexo"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-2.5 pt-8 backdrop-blur-[1px] select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full flex-col overflow-hidden rounded-2xl border border-[#d6dbe5] bg-white shadow-2xl dark:border-[#2e3545] dark:bg-[#161a24]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#e2e5ec] px-3 py-2.5 dark:border-[#242936]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="text-xs font-semibold text-[#111827] dark:text-[#f8fafc]">
                Respaldo y sesión
              </div>
              <div className="text-[10px] text-[#64748b] dark:text-[#94a3b8]">
                Protege tus espacios, colecciones, herramientas y pestañas
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[#64748b] hover:bg-black/5 dark:text-[#94a3b8]"
            aria-label="Cerrar respaldo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="nexo-scrollbar space-y-3 overflow-y-auto p-3 text-xs">
          {/* Bloque 1: Auto-guardado de la sesión activa */}
          <section className="rounded-xl border border-[#e2e5ec] bg-[#f8f9fb] p-2.5 dark:border-[#242936] dark:bg-[#111318]">
            <div className="flex items-center gap-1.5 font-semibold text-[#111827] dark:text-[#f8fafc]">
              <History className="h-3.5 w-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
              <span>Auto-guardado de sesión activa</span>
            </div>

            {backup ? (
              <p className="mt-1 text-[11px] leading-relaxed text-[#475569] dark:text-[#94a3b8]">
                Último respaldo: <strong className="text-[#111827] dark:text-[#f3f4f6]">{backupTabCount} pestaña(s)</strong>{' '}
                del espacio <strong className="text-[#111827] dark:text-[#f3f4f6]">«{backup.workspaceName}»</strong>{' '}
                ({formatSavedTime(backup.savedAt)}).
              </p>
            ) : (
              <p className="mt-1 text-[11px] leading-relaxed text-[#64748b] dark:text-[#94a3b8]">
                Nexo guarda automáticamente tus pestañas y colecciones abiertas en segundo plano en cuanto abras páginas web.
              </p>
            )}

            <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#e2e5ec] bg-white px-2 py-1.5 text-[11px] text-[#334155] dark:border-[#242936] dark:bg-[#161a24] dark:text-[#e2e8f0]">
              <span>Restaurar pestañas automáticamente al abrir Chrome</span>
              <input
                type="checkbox"
                checked={persisted.settings.autoRestoreSessionOnStartup !== false}
                onChange={(e) => void setAutoRestoreSessionOnStartup(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2563eb]"
              />
            </label>

            <label className="mt-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#e2e5ec] bg-white px-2 py-1.5 text-[11px] text-[#334155] dark:border-[#242936] dark:bg-[#161a24] dark:text-[#e2e8f0]">
              <span>Conservar sesiones abiertas (ChatGPT, Notion, correo) al cerrar con la X</span>
              <input
                type="checkbox"
                checked={persisted.settings.keepSessionsAcrossRestart !== false}
                onChange={(e) => void setKeepSessionsAcrossRestart(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#2563eb]"
              />
            </label>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void saveCurrentSessionBackupNow()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbe5] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#eef2f7] dark:border-[#2e3545] dark:bg-[#191e29] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Guardar pestañas</span>
              </button>

              <button
                type="button"
                onClick={() => void protectActiveSessionCookiesNow()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Asegurar sesiones</span>
              </button>

              <button
                type="button"
                disabled={!backup}
                onClick={() => {
                  setOpen(false)
                  void restoreLastSessionBackup()
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restaurar sesión</span>
              </button>
            </div>
          </section>

          {/* Bloque 2: Respaldo completo portable JSON */}
          <section className="rounded-xl border border-[#e2e5ec] bg-[#f8f9fb] p-2.5 dark:border-[#242936] dark:bg-[#111318]">
            <div className="font-semibold text-[#111827] dark:text-[#f8fafc]">
              Respaldo completo en 1 archivo JSON
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#64748b] dark:text-[#94a3b8]">
              Incluye todos tus espacios ({persisted.workspaces.length}), colecciones ocultas (
              {persisted.hiddenCollections.length}), herramientas ({persisted.tools.items.length}),
              ajustes y las pestañas abiertas ahora mismo.
            </p>

            <div className="mt-2.5 flex gap-1.5">
              <button
                type="button"
                onClick={handleExportFull}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exportar todo</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbe5] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#334155] hover:bg-[#eef2f7] dark:border-[#2e3545] dark:bg-[#191e29] dark:text-[#e2e8f0] dark:hover:bg-[#242b3b]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Importar todo</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportChange(e)}
                className="hidden"
              />
            </div>
          </section>

          {/* Bloque 3: Ajuste recomendado de Chrome para conservar sesiones de correo y portales */}
          <section className="rounded-xl border border-blue-500/20 bg-blue-50/70 p-2.5 dark:border-blue-400/20 dark:bg-blue-500/10">
            <div className="text-[11px] font-semibold text-blue-900 dark:text-blue-200">
              Conservar sesiones de correo y portales al cerrar Chrome
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-blue-800/90 dark:text-blue-300/90">
              Nexo ya protege tu correo contra suspensiones y reabre tus pestañas si Chrome se cierra por error. Para que Chrome también conserve las cookies de sesión (evitando volver a iniciar sesión en tu correo), activa «Abrir todo como estaba antes de cerrar» y verifica que no borre datos al cerrar las ventanas:
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  void openStartupSettings()
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#1d4ed8] shadow-2xs hover:bg-blue-50 dark:bg-[#191e29] dark:text-[#93c5fd] dark:hover:bg-[#242b3b]"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Abrir «Al iniciar»</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  void openSiteDataSettings()
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#1d4ed8] shadow-2xs hover:bg-blue-50 dark:bg-[#191e29] dark:text-[#93c5fd] dark:hover:bg-[#242b3b]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Datos de sitios / cookies</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
