import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_BOOKMARK_FOLDER, INTERNAL_NEWTAB_URL } from '@shared/constants'
import type { DownloadItemState, PermissionRule } from '@shared/types'
import { BookmarkService } from '../../src/main/bookmarks/BookmarkService'
import { HistoryService } from '../../src/main/history/HistoryService'
import { FileStorageAdapter } from '../../src/main/persistence/FileStorageAdapter'

describe('Fase 4 — Historial, favoritos, permisos y descargas', () => {
  let tempDir: string
  let storage: FileStorageAdapter

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'nexo-features-test-'))
    storage = new FileStorageAdapter(tempDir)
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('HistoryService', () => {
    it('registra visitas http/https y rechaza URLs internas o peligrosas', async () => {
      const history = new HistoryService(storage)

      await history.recordVisit('default', {
        url: 'https://electronjs.org/docs',
        title: 'Electron Docs',
        favicon: 'https://electronjs.org/favicon.ico'
      })
      await history.recordVisit('default', {
        url: 'http://127.0.0.1:8080/panel',
        title: 'Panel Local',
        favicon: null
      })
      await history.recordVisit('default', {
        url: INTERNAL_NEWTAB_URL,
        title: 'Nueva pestaña',
        favicon: null
      })
      await history.recordVisit('default', {
        url: 'javascript:alert(1)',
        title: 'XSS',
        favicon: null
      })
      await history.recordVisit('default', {
        url: 'file:///C:/Windows/win.ini',
        title: 'Archivo local',
        favicon: null
      })

      const entries = await history.list('default')
      expect(entries).toHaveLength(2)
      expect(entries.map((entry) => entry.url)).toEqual([
        'http://127.0.0.1:8080/panel',
        'https://electronjs.org/docs'
      ])
    })

    it('deduplica visitas consecutivas a la misma URL incrementando visitCount y actualizando título', async () => {
      const history = new HistoryService(storage)

      await history.recordVisit('default', {
        url: 'https://github.com/electron/electron',
        title: 'GitHub inicial',
        favicon: null
      })
      await history.recordVisit('default', {
        url: 'https://github.com/electron/electron',
        title: 'Electron en GitHub',
        favicon: 'https://github.com/favicon.ico'
      })

      const entries = await history.list('default')
      expect(entries).toHaveLength(1)
      expect(entries[0].visitCount).toBe(2)
      expect(entries[0].title).toBe('Electron en GitHub')
      expect(entries[0].favicon).toBe('https://github.com/favicon.ico')
    })

    it('filtra entradas con list(profileId, query) por título y por URL', async () => {
      const history = new HistoryService(storage)

      await history.recordVisit('default', {
        url: 'https://developer.mozilla.org/es/',
        title: 'MDN Web Docs',
        favicon: null
      })
      await history.recordVisit('default', {
        url: 'https://vite.dev/guide/',
        title: 'Guía rápida de Vite',
        favicon: null
      })

      const byTitle = await history.list('default', 'guía rápida')
      expect(byTitle).toHaveLength(1)
      expect(byTitle[0].url).toBe('https://vite.dev/guide/')

      const byUrl = await history.list('default', 'mozilla.org')
      expect(byUrl).toHaveLength(1)
      expect(byUrl[0].title).toBe('MDN Web Docs')
    })

    it('elimina una entrada individual y limpia todo el historial de un perfil', async () => {
      const history = new HistoryService(storage)

      await history.recordVisit('default', {
        url: 'https://ejemplo1.com/',
        title: 'Ejemplo 1',
        favicon: null
      })
      await history.recordVisit('default', {
        url: 'https://ejemplo2.com/',
        title: 'Ejemplo 2',
        favicon: null
      })

      const initial = await history.list('default')
      expect(initial).toHaveLength(2)

      await history.deleteEntry('default', initial[0].id)
      const afterDelete = await history.list('default')
      expect(afterDelete).toHaveLength(1)
      expect(afterDelete[0].id).toBe(initial[1].id)

      await history.clearProfile('default')
      await expect(history.list('default')).resolves.toEqual([])

      // Verificar persistencia del borrado en disco con una nueva instancia
      const reloadedHistory = new HistoryService(storage)
      await expect(reloadedHistory.list('default')).resolves.toEqual([])
    })

    it('mantiene aislamiento completo del historial entre dos perfiles distintos', async () => {
      const history = new HistoryService(storage)

      await history.recordVisit('personal', {
        url: 'https://noticias.example.com/',
        title: 'Noticias Personales',
        favicon: null
      })
      await history.recordVisit('trabajo', {
        url: 'https://erp.example.com/',
        title: 'ERP Corporativo',
        favicon: null
      })

      const personalEntries = await history.list('personal')
      const workEntries = await history.list('trabajo')

      expect(personalEntries).toHaveLength(1)
      expect(personalEntries[0].url).toBe('https://noticias.example.com/')

      expect(workEntries).toHaveLength(1)
      expect(workEntries[0].url).toBe('https://erp.example.com/')

      await history.clearProfile('personal')
      await expect(history.list('personal')).resolves.toEqual([])
      await expect(history.list('trabajo')).resolves.toHaveLength(1)
    })
  })

  describe('BookmarkService', () => {
    it('añade favoritos con carpeta por defecto o personalizada, evita duplicados y rechaza protocolos inseguros', async () => {
      const bookmarks = new BookmarkService(storage)

      const defaultFolderRes = await bookmarks.add('default', {
        title: '  Electron  ',
        url: 'https://www.electronjs.org/',
        favicon: 'https://www.electronjs.org/favicon.ico'
      })
      expect(defaultFolderRes.ok).toBe(true)
      expect(defaultFolderRes.bookmark?.title).toBe('Electron')
      expect(defaultFolderRes.bookmark?.folder).toBe(DEFAULT_BOOKMARK_FOLDER)

      const customFolderRes = await bookmarks.add('default', {
        title: 'Documentación TypeScript',
        url: 'https://www.typescriptlang.org/',
        folder: 'Desarrollo'
      })
      expect(customFolderRes.ok).toBe(true)
      expect(customFolderRes.bookmark?.folder).toBe('Desarrollo')

      // Duplicado por URL
      const duplicateRes = await bookmarks.add('default', {
        title: 'Otro título',
        url: 'https://www.electronjs.org/'
      })
      expect(duplicateRes.ok).toBe(false)

      // Protocolos inseguros rechazados
      const fileRes = await bookmarks.add('default', {
        title: 'Win ini',
        url: 'file:///C:/Windows/win.ini'
      })
      expect(fileRes.ok).toBe(false)

      const jsRes = await bookmarks.add('default', {
        title: 'XSS',
        url: 'javascript:alert(1)'
      })
      expect(jsRes.ok).toBe(false)

      expect(bookmarks.list('default')).toHaveLength(2)
    })

    it('actualiza título y carpeta, alterna estado con toggleUrl y persiste en disco', async () => {
      const bookmarks = new BookmarkService(storage)

      const toggledOn = await bookmarks.toggleUrl('default', {
        url: 'https://vitest.dev/',
        title: 'Vitest',
        favicon: 'https://vitest.dev/favicon.ico'
      })
      expect(toggledOn.ok).toBe(true)
      expect(toggledOn.removed).toBe(false)
      expect(toggledOn.bookmark).toBeDefined()

      const bookmarkId = toggledOn.bookmark!.id
      const updated = await bookmarks.update('default', {
        bookmarkId,
        title: 'Vitest Testing',
        folder: 'QA'
      })
      expect(updated.ok).toBe(true)
      expect(updated.bookmark?.title).toBe('Vitest Testing')
      expect(updated.bookmark?.folder).toBe('QA')

      // Verificar persistencia real recargando desde FileStorageAdapter
      const reloaded = new BookmarkService(storage)
      await reloaded.ensureLoaded('default')
      const persistedList = reloaded.list('default')
      expect(persistedList).toHaveLength(1)
      expect(persistedList[0].title).toBe('Vitest Testing')
      expect(persistedList[0].folder).toBe('QA')

      // Alternar de nuevo elimina el favorito existente y persiste el cambio
      const toggledOff = await reloaded.toggleUrl('default', {
        url: 'https://vitest.dev/',
        title: 'Vitest Testing',
        favicon: null
      })
      expect(toggledOff.ok).toBe(true)
      expect(toggledOff.removed).toBe(true)
      expect(reloaded.list('default')).toEqual([])

      const verifyEmpty = new BookmarkService(storage)
      await verifyEmpty.ensureLoaded('default')
      expect(verifyEmpty.list('default')).toEqual([])
    })

    it('mantiene aislamiento completo de favoritos entre perfiles distintos', async () => {
      const bookmarks = new BookmarkService(storage)

      await bookmarks.add('personal', {
        title: 'Recetas',
        url: 'https://recetas.example.com/'
      })
      await bookmarks.add('trabajo', {
        title: 'Jira',
        url: 'https://jira.example.com/',
        folder: 'Gestión'
      })

      const personalList = bookmarks.list('personal')
      const workList = bookmarks.list('trabajo')

      expect(personalList).toHaveLength(1)
      expect(personalList[0].url).toBe('https://recetas.example.com/')

      expect(workList).toHaveLength(1)
      expect(workList[0].url).toBe('https://jira.example.com/')
      expect(workList[0].folder).toBe('Gestión')
    })
  })

  describe('FileStorageAdapter (permisos y descargas por perfil)', () => {
    it('guarda y recupera permissions.json y downloads.json de forma independiente por perfil', async () => {
      const personalRules: PermissionRule[] = [
        {
          id: 'perm-1',
          origin: 'https://meet.example.com',
          permission: 'media',
          decision: 'allow',
          updatedAt: 1700000000000
        }
      ]
      const workRules: PermissionRule[] = [
        {
          id: 'perm-2',
          origin: 'https://maps.example.com',
          permission: 'geolocation',
          decision: 'deny',
          updatedAt: 1700000005000
        }
      ]

      const personalDownloads: DownloadItemState[] = [
        {
          id: 'dl-1',
          fileName: 'factura.pdf',
          url: 'https://banco.example.com/factura.pdf',
          savePath: path.join(tempDir, 'factura.pdf'),
          mimeType: 'application/pdf',
          receivedBytes: 2048,
          totalBytes: 2048,
          state: 'completed',
          isPaused: false,
          startedAt: 1700000010000,
          completedAt: 1700000011000
        }
      ]
      const workDownloads: DownloadItemState[] = [
        {
          id: 'dl-2',
          fileName: 'reporte.csv',
          url: 'https://bi.example.com/reporte.csv',
          savePath: path.join(tempDir, 'reporte.csv'),
          mimeType: 'text/csv',
          receivedBytes: 512,
          totalBytes: 1024,
          state: 'cancelled',
          isPaused: false,
          startedAt: 1700000020000,
          completedAt: 1700000021000
        }
      ]

      await storage.saveProfilePermissions('personal', personalRules)
      await storage.saveProfilePermissions('trabajo', workRules)
      await storage.saveProfileDownloads('personal', personalDownloads)
      await storage.saveProfileDownloads('trabajo', workDownloads)

      await expect(storage.loadProfilePermissions('personal')).resolves.toEqual(personalRules)
      await expect(storage.loadProfilePermissions('trabajo')).resolves.toEqual(workRules)
      await expect(storage.loadProfileDownloads('personal')).resolves.toEqual(personalDownloads)
      await expect(storage.loadProfileDownloads('trabajo')).resolves.toEqual(workDownloads)
    })

    it('tolera JSON corrupto en permissions.json y downloads.json devolviendo listas vacías', async () => {
      const corruptedDir = path.join(tempDir, 'profiles', 'corrupto')
      await mkdir(corruptedDir, { recursive: true })
      await writeFile(path.join(corruptedDir, 'permissions.json'), '{ "rules": [', 'utf8')
      await writeFile(path.join(corruptedDir, 'downloads.json'), '<<<corrupto>>>', 'utf8')

      await expect(storage.loadProfilePermissions('corrupto')).resolves.toEqual([])
      await expect(storage.loadProfileDownloads('corrupto')).resolves.toEqual([])
    })
  })
})
