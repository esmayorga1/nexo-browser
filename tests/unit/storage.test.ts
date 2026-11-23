import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { INTERNAL_NEWTAB_URL } from '@shared/constants'
import type { ProfileConfig, ProfileRecord } from '@shared/types'
import { FileStorageAdapter } from '../../src/main/persistence/FileStorageAdapter'
import type { PersistedProfileSession } from '../../src/main/persistence/StoragePort'

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath)
    return true
  } catch {
    return false
  }
}

describe('FileStorageAdapter', () => {
  let tempDir: string
  let storage: FileStorageAdapter

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'nexo-storage-test-'))
    storage = new FileStorageAdapter(tempDir)
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('devuelve null y lista vacía al leer sobre un directorio vacío sin lanzar errores', async () => {
    await expect(storage.loadAppState()).resolves.toBeNull()
    await expect(storage.listProfiles()).resolves.toEqual([])
    await expect(storage.loadProfileConfig('default')).resolves.toBeNull()
    await expect(storage.loadProfileSession('default')).resolves.toBeNull()
  })

  it('guarda y recupera app-state.json correctamente', async () => {
    const state = {
      activeProfileId: 'trabajo',
      isSidebarOpen: false,
      sidebarWidth: 300
    }

    await storage.saveAppState(state)

    const loaded = await storage.loadAppState()
    expect(loaded).toEqual(state)

    const rawFile = await readFile(path.join(tempDir, 'app-state.json'), 'utf8')
    expect(JSON.parse(rawFile)).toEqual(state)
  })

  it('guarda y recupera profiles.json y la configuración individual por perfil', async () => {
    const profiles: ProfileRecord[] = [
      {
        id: 'default',
        name: 'Personal',
        partition: 'persist:profile-default',
        accentColor: '#2563eb',
        createdAt: 1700000000000
      },
      {
        id: 'trabajo',
        name: 'Trabajo',
        partition: 'persist:profile-trabajo',
        accentColor: '#059669',
        createdAt: 1700000001000
      }
    ]
    const workConfig: ProfileConfig = {
      theme: 'dark',
      searchEngineId: 'duckduckgo'
    }

    await storage.saveProfiles(profiles)
    await storage.saveProfileConfig('trabajo', workConfig)

    await expect(storage.listProfiles()).resolves.toEqual(profiles)
    await expect(storage.loadProfileConfig('trabajo')).resolves.toEqual(workConfig)
    await expect(
      pathExists(path.join(tempDir, 'profiles', 'trabajo', 'config.json'))
    ).resolves.toBe(true)
  })

  it('mantiene archivos config.json completamente independientes para dos perfiles distintos', async () => {
    const personalConfig: ProfileConfig = {
      theme: 'light',
      searchEngineId: 'google'
    }
    const devConfig: ProfileConfig = {
      theme: 'dark',
      searchEngineId: 'bing'
    }

    await storage.saveProfileConfig('personal', personalConfig)
    await storage.saveProfileConfig('desarrollo', devConfig)

    const personalPath = path.join(tempDir, 'profiles', 'personal', 'config.json')
    const devPath = path.join(tempDir, 'profiles', 'desarrollo', 'config.json')

    expect(personalPath).not.toBe(devPath)
    await expect(pathExists(personalPath)).resolves.toBe(true)
    await expect(pathExists(devPath)).resolves.toBe(true)

    await expect(storage.loadProfileConfig('personal')).resolves.toEqual(personalConfig)
    await expect(storage.loadProfileConfig('desarrollo')).resolves.toEqual(devConfig)

    // Actualizar un perfil no altera el archivo del otro
    const updatedDevConfig: ProfileConfig = {
      theme: 'light',
      searchEngineId: 'duckduckgo'
    }
    await storage.saveProfileConfig('desarrollo', updatedDevConfig)

    await expect(storage.loadProfileConfig('personal')).resolves.toEqual(personalConfig)
    await expect(storage.loadProfileConfig('desarrollo')).resolves.toEqual(updatedDevConfig)
  })

  it('elimina los datos locales de un perfil sin afectar a otros perfiles', async () => {
    const configA: ProfileConfig = { theme: 'light', searchEngineId: 'google' }
    const configB: ProfileConfig = { theme: 'dark', searchEngineId: 'duckduckgo' }

    await storage.saveProfileConfig('perfil_a', configA)
    await storage.saveProfileConfig('perfil_b', configB)

    await storage.deleteProfileData('perfil_a')

    await expect(pathExists(path.join(tempDir, 'profiles', 'perfil_a'))).resolves.toBe(false)
    await expect(storage.loadProfileConfig('perfil_a')).resolves.toBeNull()

    await expect(
      pathExists(path.join(tempDir, 'profiles', 'perfil_b', 'config.json'))
    ).resolves.toBe(true)
    await expect(storage.loadProfileConfig('perfil_b')).resolves.toEqual(configB)
  })

  it('rechaza identificadores de perfil maliciosos para prevenir path traversal', async () => {
    const config: ProfileConfig = { theme: 'dark', searchEngineId: 'google' }

    await expect(storage.loadProfileConfig('../evil')).rejects.toThrow()
    await expect(storage.saveProfileConfig('../evil', config)).rejects.toThrow()
    await expect(storage.loadProfileSession('../evil')).rejects.toThrow()
    await expect(storage.deleteProfileData('../evil')).rejects.toThrow()
    await expect(storage.loadProfileConfig('foo/bar')).rejects.toThrow()
    await expect(storage.deleteProfileData('..\\escape')).rejects.toThrow()
  })

  it('se recupera de forma segura si app-state.json, profiles.json o config.json contienen JSON corrupto', async () => {
    await writeFile(path.join(tempDir, 'app-state.json'), '{ json corrupto !!!', 'utf8')
    await writeFile(path.join(tempDir, 'profiles.json'), '<<<no es json>>>', 'utf8')

    const profileDir = path.join(tempDir, 'profiles', 'default')
    await mkdir(profileDir, { recursive: true })
    await writeFile(path.join(profileDir, 'config.json'), '{ "theme": ', 'utf8')

    await expect(storage.loadAppState()).resolves.toBeNull()
    await expect(storage.listProfiles()).resolves.toEqual([])
    await expect(storage.loadProfileConfig('default')).resolves.toBeNull()
  })

  describe('persistencia de sesiones por perfil (session.json)', () => {
    it('guarda y recupera una sesión completa con múltiples espacios, grupos colapsados y pestañas fijadas/agrupadas', async () => {
      const session: PersistedProfileSession = {
        activeWorkspaceId: 'ws-dev',
        workspaces: [
          {
            id: 'workspace-general',
            name: 'General',
            color: '#2563eb',
            icon: 'layers',
            activeTabId: 'tab-pin-1',
            createdAt: 1700000000000
          },
          {
            id: 'ws-dev',
            name: 'Desarrollo',
            color: '#7c3aed',
            icon: 'code',
            activeTabId: 'tab-grp-1',
            createdAt: 1700000005000
          }
        ],
        groups: [
          {
            id: 'grp-docs',
            workspaceId: 'ws-dev',
            name: 'Documentación',
            color: '#059669',
            isCollapsed: true,
            order: 0,
            createdAt: 1700000010000
          }
        ],
        tabs: [
          {
            id: 'tab-pin-1',
            workspaceId: 'workspace-general',
            groupId: null,
            title: 'Correo',
            url: 'https://mail.example.com/',
            favicon: 'https://mail.example.com/favicon.ico',
            isPinned: true,
            order: 0,
            createdAt: 1700000001000
          },
          {
            id: 'tab-grp-1',
            workspaceId: 'ws-dev',
            groupId: 'grp-docs',
            title: 'Documentación Electron',
            url: 'https://www.electronjs.org/docs',
            favicon: 'https://www.electronjs.org/favicon.ico',
            isPinned: false,
            order: 0,
            createdAt: 1700000015000
          },
          {
            id: 'tab-free-1',
            workspaceId: 'ws-dev',
            groupId: null,
            title: 'Nueva pestaña',
            url: INTERNAL_NEWTAB_URL,
            favicon: null,
            isPinned: false,
            order: 1,
            createdAt: 1700000020000
          }
        ]
      }

      await storage.saveProfileSession('default', session)

      const sessionPath = path.join(tempDir, 'profiles', 'default', 'session.json')
      await expect(pathExists(sessionPath)).resolves.toBe(true)

      const loaded = await storage.loadProfileSession('default')
      expect(loaded).toEqual(session)
    })

    it('devuelve null si session.json no existe o contiene JSON corrupto', async () => {
      await expect(storage.loadProfileSession('sin_sesion')).resolves.toBeNull()

      const profileDir = path.join(tempDir, 'profiles', 'corrupto')
      await mkdir(profileDir, { recursive: true })
      await writeFile(path.join(profileDir, 'session.json'), '{ "workspaces": [', 'utf8')

      await expect(storage.loadProfileSession('corrupto')).resolves.toBeNull()
    })

    it('sanitiza URLs y favicons peligrosos al restaurar un session.json manipulado en disco', async () => {
      const profileDir = path.join(tempDir, 'profiles', 'tampered')
      await mkdir(profileDir, { recursive: true })

      const maliciousSession = {
        activeWorkspaceId: 'workspace-general',
        workspaces: [
          {
            id: 'workspace-general',
            name: 'General',
            color: '#2563eb',
            icon: 'layers',
            activeTabId: 'tab-js',
            createdAt: 1700000000000
          }
        ],
        groups: [],
        tabs: [
          {
            id: 'tab-js',
            workspaceId: 'workspace-general',
            groupId: null,
            title: 'Ataque XSS',
            url: 'javascript:alert(1)',
            favicon: 'https://example.com/favicon.ico',
            isPinned: false,
            order: 0,
            createdAt: 1700000001000
          },
          {
            id: 'tab-file',
            workspaceId: 'workspace-general',
            groupId: null,
            title: 'Archivo local',
            url: 'file:///C:/Windows/win.ini',
            favicon: 'file:///C:/Windows/win.ini',
            isPinned: true,
            order: 1,
            createdAt: 1700000002000
          },
          {
            id: 'tab-bad-favicon',
            workspaceId: 'workspace-general',
            groupId: null,
            title: 'Sitio legítimo',
            url: 'https://example.org/seguro',
            favicon: 'javascript:void(0)',
            isPinned: false,
            order: 2,
            createdAt: 1700000003000
          }
        ]
      }

      await writeFile(
        path.join(profileDir, 'session.json'),
        JSON.stringify(maliciousSession, null, 2),
        'utf8'
      )

      const restored = await storage.loadProfileSession('tampered')
      expect(restored).not.toBeNull()

      const tabJs = restored?.tabs.find((t) => t.id === 'tab-js')
      const tabFile = restored?.tabs.find((t) => t.id === 'tab-file')
      const tabBadFavicon = restored?.tabs.find((t) => t.id === 'tab-bad-favicon')

      expect(tabJs?.url).toBe(INTERNAL_NEWTAB_URL)
      expect(tabJs?.favicon).toBeNull()

      expect(tabFile?.url).toBe(INTERNAL_NEWTAB_URL)
      expect(tabFile?.favicon).toBeNull()

      expect(tabBadFavicon?.url).toBe('https://example.org/seguro')
      expect(tabBadFavicon?.favicon).toBeNull()
    })

    it('mantiene archivos session.json totalmente independientes entre dos perfiles distintos', async () => {
      const sessionPersonal: PersistedProfileSession = {
        activeWorkspaceId: 'workspace-general',
        workspaces: [
          {
            id: 'workspace-general',
            name: 'General',
            color: '#2563eb',
            icon: 'layers',
            activeTabId: 'tab-p1',
            createdAt: 1700000000000
          }
        ],
        groups: [],
        tabs: [
          {
            id: 'tab-p1',
            workspaceId: 'workspace-general',
            groupId: null,
            title: 'Noticias',
            url: 'https://noticias.example.com/',
            favicon: null,
            isPinned: false,
            order: 0,
            createdAt: 1700000001000
          }
        ]
      }

      const sessionTrabajo: PersistedProfileSession = {
        activeWorkspaceId: 'ws-clientes',
        workspaces: [
          {
            id: 'ws-clientes',
            name: 'Clientes',
            color: '#059669',
            icon: 'briefcase',
            activeTabId: 'tab-t1',
            createdAt: 1700000010000
          }
        ],
        groups: [
          {
            id: 'grp-crm',
            workspaceId: 'ws-clientes',
            name: 'CRM',
            color: '#d97706',
            isCollapsed: false,
            order: 0,
            createdAt: 1700000011000
          }
        ],
        tabs: [
          {
            id: 'tab-t1',
            workspaceId: 'ws-clientes',
            groupId: 'grp-crm',
            title: 'Panel CRM',
            url: 'https://crm.example.com/',
            favicon: 'https://crm.example.com/favicon.ico',
            isPinned: false,
            order: 0,
            createdAt: 1700000012000
          }
        ]
      }

      await storage.saveProfileSession('personal', sessionPersonal)
      await storage.saveProfileSession('trabajo', sessionTrabajo)

      const personalPath = path.join(tempDir, 'profiles', 'personal', 'session.json')
      const trabajoPath = path.join(tempDir, 'profiles', 'trabajo', 'session.json')

      expect(personalPath).not.toBe(trabajoPath)
      await expect(pathExists(personalPath)).resolves.toBe(true)
      await expect(pathExists(trabajoPath)).resolves.toBe(true)

      await expect(storage.loadProfileSession('personal')).resolves.toEqual(sessionPersonal)
      await expect(storage.loadProfileSession('trabajo')).resolves.toEqual(sessionTrabajo)
    })
  })
})
