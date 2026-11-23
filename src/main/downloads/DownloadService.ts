import { app, shell, type DownloadItem, type Session } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename, extname, join, parse } from 'node:path'
import { MAX_DOWNLOAD_RECORDS } from '@shared/constants'
import type { DownloadActionResult, DownloadItemState, DownloadState } from '@shared/types'
import type { ProfileStoragePort } from '../persistence/StoragePort'

const FALLBACK_FILE_NAME = 'archivo-descargado'
const MAX_FILENAME_LENGTH = 180
const PROGRESS_THROTTLE_MS = 120

function makeDownloadKey(profileId: string, downloadId: string): string {
  return `${profileId}:${downloadId}`
}

/**
 * Sanitiza un nombre de archivo recibido desde un servidor remoto para Windows:
 * conserva solo el nombre base, elimina caracteres prohibidos y aplica un respaldo seguro.
 */
export function sanitizeFileName(rawName: string): string {
  const normalizedSeparators = rawName.replace(/\\/g, '/')
  const base = basename(normalizedSeparators)
  // Eliminar caracteres inválidos de Windows y caracteres de control ASCII
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim()

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return FALLBACK_FILE_NAME
  }

  if (cleaned.length <= MAX_FILENAME_LENGTH) {
    return cleaned
  }

  const ext = extname(cleaned).slice(0, 20)
  const stem = cleaned.slice(0, Math.max(1, MAX_FILENAME_LENGTH - ext.length))
  return `${stem}${ext}`
}

function resolveUniqueSavePathSync(downloadsDir: string, sanitizedName: string): string {
  mkdirSync(downloadsDir, { recursive: true })

  let candidate = join(downloadsDir, sanitizedName)
  if (!existsSync(candidate)) {
    return candidate
  }

  const parsed = parse(sanitizedName)
  const baseName = parsed.name || FALLBACK_FILE_NAME
  const extension = parsed.ext

  let counter = 1
  while (existsSync(candidate)) {
    candidate = join(downloadsDir, `${baseName} (${counter})${extension}`)
    counter += 1
  }

  return candidate
}

/**
 * Gestiona descargas de archivos por perfil enganchadas al evento will-download de Electron,
 * sin diálogos bloqueantes, con sanitización de nombres y persistencia en downloads.json.
 */
export class DownloadService {
  private readonly attachedSessions = new WeakSet<Session>()
  private readonly recordsByProfile = new Map<string, DownloadItemState[]>()
  private readonly loadedProfiles = new Set<string>()
  private readonly activeItemsByKey = new Map<string, DownloadItem>()
  private readonly lastEmitByKey = new Map<string, number>()

  constructor(
    private readonly storage: ProfileStoragePort,
    private readonly onStateChanged?: () => void
  ) {}

  public async ensureLoaded(profileId: string): Promise<void> {
    if (this.loadedProfiles.has(profileId)) {
      return
    }
    const stored = await this.storage.loadProfileDownloads(profileId)
    const sanitized = stored.slice(0, MAX_DOWNLOAD_RECORDS).map((item) => ({
      ...item,
      // Si una descarga quedó en progreso en una sesión anterior cerrada, marcarla interrumpida
      state: item.state === 'progressing' ? ('interrupted' as DownloadState) : item.state,
      isPaused: false
    }))
    this.recordsByProfile.set(profileId, sanitized)
    this.loadedProfiles.add(profileId)
  }

  public attachToSession(profileId: string, targetSession: Session): void {
    if (this.attachedSessions.has(targetSession)) {
      return
    }
    this.attachedSessions.add(targetSession)

    targetSession.on('will-download', (_event, item) => {
      const downloadsDir = this.getDownloadsDirectory()
      const safeFileName = sanitizeFileName(item.getFilename())
      const uniqueSavePath = resolveUniqueSavePathSync(downloadsDir, safeFileName)
      const finalFileName = basename(uniqueSavePath)

      // setSavePath debe invocarse síncronamente para evitar el cuadro nativo "Guardar como"
      item.setSavePath(uniqueSavePath)

      const records = this.getOrCreateRecords(profileId)
      const downloadId = this.generateUniqueId(records)
      const key = makeDownloadKey(profileId, downloadId)

      const record: DownloadItemState = {
        id: downloadId,
        fileName: finalFileName,
        url: item.getURL(),
        savePath: uniqueSavePath,
        mimeType: item.getMimeType() || 'application/octet-stream',
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        state: 'progressing',
        isPaused: item.isPaused(),
        startedAt: Date.now(),
        completedAt: null
      }

      records.unshift(record)
      if (records.length > MAX_DOWNLOAD_RECORDS) {
        records.length = MAX_DOWNLOAD_RECORDS
      }

      this.activeItemsByKey.set(key, item)
      this.lastEmitByKey.set(key, Date.now())
      this.onStateChanged?.()

      item.on('updated', (_updateEvent, state) => {
        record.receivedBytes = item.getReceivedBytes()
        record.totalBytes = item.getTotalBytes()
        record.isPaused = item.isPaused()
        record.state = state === 'interrupted' ? 'interrupted' : 'progressing'

        const now = Date.now()
        const lastEmit = this.lastEmitByKey.get(key) ?? 0
        if (now - lastEmit >= PROGRESS_THROTTLE_MS) {
          this.lastEmitByKey.set(key, now)
          this.onStateChanged?.()
        }
      })

      item.once('done', (_doneEvent, state) => {
        record.receivedBytes = item.getReceivedBytes()
        record.totalBytes = Math.max(item.getTotalBytes(), record.receivedBytes)
        record.isPaused = false
        record.completedAt = Date.now()

        if (state === 'completed') {
          record.state = 'completed'
        } else if (state === 'cancelled') {
          record.state = 'cancelled'
        } else {
          record.state = 'interrupted'
        }

        this.activeItemsByKey.delete(key)
        this.lastEmitByKey.delete(key)

        void this.persistRecords(profileId)
        this.onStateChanged?.()
      })
    })
  }

  public list(profileId: string): DownloadItemState[] {
    const records = this.recordsByProfile.get(profileId) ?? []
    return records.map((item) => ({ ...item }))
  }

  public pause(profileId: string, downloadId: string): DownloadActionResult {
    const key = makeDownloadKey(profileId, downloadId)
    const item = this.activeItemsByKey.get(key)
    const record = this.findRecord(profileId, downloadId)
    if (!item || !record) {
      return { ok: false, error: 'La descarga ya no está activa.' }
    }

    if (!item.isPaused()) {
      item.pause()
      record.isPaused = true
      this.onStateChanged?.()
    }
    return { ok: true }
  }

  public resume(profileId: string, downloadId: string): DownloadActionResult {
    const key = makeDownloadKey(profileId, downloadId)
    const item = this.activeItemsByKey.get(key)
    const record = this.findRecord(profileId, downloadId)
    if (!item || !record) {
      return { ok: false, error: 'La descarga ya no está activa.' }
    }

    if (item.canResume()) {
      item.resume()
      record.isPaused = false
      record.state = 'progressing'
      this.onStateChanged?.()
      return { ok: true }
    }

    return { ok: false, error: 'Esta descarga no puede reanudarse.' }
  }

  public cancel(profileId: string, downloadId: string): DownloadActionResult {
    const key = makeDownloadKey(profileId, downloadId)
    const item = this.activeItemsByKey.get(key)
    const record = this.findRecord(profileId, downloadId)
    if (!item || !record) {
      return { ok: false, error: 'La descarga ya no está activa.' }
    }

    item.cancel()
    record.state = 'cancelled'
    record.isPaused = false
    this.onStateChanged?.()
    return { ok: true }
  }

  public async openFile(profileId: string, downloadId: string): Promise<DownloadActionResult> {
    const record = this.findRecord(profileId, downloadId)
    if (!record) {
      return { ok: false, error: 'No se encontró la descarga solicitada en el perfil activo.' }
    }
    if (record.state !== 'completed') {
      return { ok: false, error: 'Solo puedes abrir archivos cuya descarga haya finalizado.' }
    }

    try {
      const info = await stat(record.savePath)
      if (!info.isFile()) {
        return { ok: false, error: 'El archivo descargado ya no se encuentra en esa ruta.' }
      }
    } catch {
      return { ok: false, error: 'El archivo descargado fue movido o eliminado del disco.' }
    }

    const openError = await shell.openPath(record.savePath)
    if (openError) {
      return { ok: false, error: `No se pudo abrir el archivo: ${openError}` }
    }
    return { ok: true }
  }

  public async showInFolder(
    profileId: string,
    downloadId: string
  ): Promise<DownloadActionResult> {
    const record = this.findRecord(profileId, downloadId)
    if (!record) {
      return { ok: false, error: 'No se encontró la descarga solicitada en el perfil activo.' }
    }

    try {
      await stat(record.savePath)
    } catch {
      return { ok: false, error: 'El archivo descargado fue movido o eliminado del disco.' }
    }

    shell.showItemInFolder(record.savePath)
    return { ok: true }
  }

  public async clearCompleted(profileId: string): Promise<void> {
    await this.ensureLoaded(profileId)
    const records = this.getOrCreateRecords(profileId)
    const remaining = records.filter((item) => item.state === 'progressing')
    this.recordsByProfile.set(profileId, remaining)
    await this.persistRecords(profileId)
    this.onStateChanged?.()
  }

  public unloadProfile(profileId: string): void {
    const prefix = `${profileId}:`
    for (const [key, item] of Array.from(this.activeItemsByKey.entries())) {
      if (key.startsWith(prefix)) {
        try {
          item.cancel()
        } catch {
          // Ignorar errores al cancelar descargas de perfil eliminado
        }
        this.activeItemsByKey.delete(key)
        this.lastEmitByKey.delete(key)
      }
    }
    this.recordsByProfile.delete(profileId)
    this.loadedProfiles.delete(profileId)
  }

  private getDownloadsDirectory(): string {
    return process.env.NEXO_DOWNLOADS_DIR || app.getPath('downloads')
  }

  private findRecord(profileId: string, downloadId: string): DownloadItemState | undefined {
    return this.recordsByProfile.get(profileId)?.find((item) => item.id === downloadId)
  }

  private getOrCreateRecords(profileId: string): DownloadItemState[] {
    let records = this.recordsByProfile.get(profileId)
    if (!records) {
      records = []
      this.recordsByProfile.set(profileId, records)
    }
    return records
  }

  private generateUniqueId(existing: DownloadItemState[]): string {
    let candidate = `dl-${randomUUID().slice(0, 8)}`
    while (existing.some((item) => item.id === candidate)) {
      candidate = `dl-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }

  private async persistRecords(profileId: string): Promise<void> {
    if (!this.recordsByProfile.has(profileId)) {
      return
    }
    try {
      const snapshot = (this.recordsByProfile.get(profileId) ?? []).map((item) => ({ ...item }))
      await this.storage.saveProfileDownloads(profileId, snapshot)
    } catch {
      // No interrumpir el flujo si falla el guardado de historial de descargas
    }
  }
}
