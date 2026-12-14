import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  NATIVE_HOST_NAME,
  PROFILE_MANAGER_STORAGE_KEY,
  createDefaultLocalProfilePrefs,
  generateInstallationId,
  isValidHexColor,
  parseHostEnvelope,
  reorderProfileIds,
  sanitizeProfileDisplayName
} from '../../extension/src/services/profileManagerProtocol'
import { FAVORITES_STORAGE_KEY, SESSION_BACKUP_STORAGE_KEY, STORAGE_KEY } from '../../extension/src/services/storage'

describe('Gestor unificado de perfiles — protocolo, seguridad y aislamiento MV3', () => {
  it('usa una llave de almacenamiento aislada que no colisiona con estado, favoritos ni respaldo', () => {
    expect(PROFILE_MANAGER_STORAGE_KEY).not.toBe(STORAGE_KEY)
    expect(PROFILE_MANAGER_STORAGE_KEY).not.toBe(FAVORITES_STORAGE_KEY)
    expect(PROFILE_MANAGER_STORAGE_KEY).not.toBe(SESSION_BACKUP_STORAGE_KEY)
    expect(NATIVE_HOST_NAME).toBe('com.nexo.profile_manager')
  })

  it('genera identificadores de instalación únicos y válidos por perfil', () => {
    const a = generateInstallationId()
    const b = generateInstallationId()
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[a-zA-Z0-9_-]{8,64}$/)
    expect(b).toMatch(/^[a-zA-Z0-9_-]{8,64}$/)
  })

  it('valida estrictamente sobres y snapshots provenientes del componente nativo', () => {
    const valid = parseHostEnvelope({
      type: 'state_snapshot',
      requestId: 'req_1',
      ok: true,
      code: 'STATE_SYNC',
      message: 'Estado actualizado.',
      snapshot: {
        hostVersion: '1.0.0',
        connected: true,
        pipeSecured: true,
        enabled: true,
        mode: 'unified',
        temporaryShowAll: false,
        activeProfileId: 'inst_trabajo_01',
        startupBehavior: 'keep_visible',
        windowsAutostart: false,
        hiddenWindowsTotal: 1,
        lastRecoveryAtUtc: null,
        profiles: [
          {
            installationId: 'inst_trabajo_01',
            name: 'Trabajo',
            color: '#2563eb',
            avatar: 'briefcase',
            order: 0,
            tabCount: 6,
            windowCount: 1,
            boundWindowCount: 1,
            hiddenWindowCount: 0,
            status: 'active',
            lastActiveTabId: 42,
            lastSeenAtUtc: '2026-11-27T22:00:00Z'
          }
        ]
      }
    })

    expect(valid).not.toBeNull()
    expect(valid?.snapshot?.profiles[0].name).toBe('Trabajo')

    // Rechaza modo inválido
    expect(
      parseHostEnvelope({
        type: 'state_snapshot',
        ok: true,
        code: 'OK',
        message: 'x',
        snapshot: {
          hostVersion: '1.0.0',
          connected: true,
          pipeSecured: true,
          enabled: true,
          mode: 'modo_inventado',
          temporaryShowAll: false,
          startupBehavior: 'keep_visible',
          windowsAutostart: false,
          hiddenWindowsTotal: 0,
          profiles: []
        }
      })
    ).toBeNull()

    // Rechaza color malicioso en un perfil
    expect(
      parseHostEnvelope({
        type: 'state_snapshot',
        ok: true,
        code: 'OK',
        message: 'x',
        snapshot: {
          hostVersion: '1.0.0',
          connected: true,
          pipeSecured: true,
          enabled: true,
          mode: 'unified',
          temporaryShowAll: false,
          startupBehavior: 'keep_visible',
          windowsAutostart: false,
          hiddenWindowsTotal: 0,
          profiles: [
            {
              installationId: 'inst_trabajo_01',
              name: 'Malicioso',
              color: 'url(javascript:alert(1))',
              avatar: 'user',
              order: 0,
              tabCount: 1,
              windowCount: 1,
              boundWindowCount: 1,
              hiddenWindowCount: 0,
              status: 'active',
              lastSeenAtUtc: '2026-11-27T22:00:00Z'
            }
          ]
        }
      })
    ).toBeNull()
  })

  it('sanitiza nombres, colores hexadecimales y reordena perfiles de forma segura', () => {
    expect(sanitizeProfileDisplayName('  \u0000Trabajo\nOficina  ')).toBe('TrabajoOficina')
    expect(sanitizeProfileDisplayName('   ')).toBe('Perfil')
    expect(sanitizeProfileDisplayName('A'.repeat(60)).length).toBe(40)

    expect(isValidHexColor('#2563eb')).toBe(true)
    expect(isValidHexColor('#fff')).toBe(false)
    expect(isValidHexColor('red')).toBe(false)

    const prefs = createDefaultLocalProfilePrefs('inst_custom_01')
    expect(prefs.installationId).toBe('inst_custom_01')
    expect(prefs.showTabCounters).toBe(true)

    expect(reorderProfileIds(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c'])
    expect(reorderProfileIds(['a', 'b', 'c'], 'b', 'down')).toEqual(['a', 'c', 'b'])
    expect(reorderProfileIds(['a', 'b', 'c'], 'a', 'up')).toEqual(['a', 'b', 'c'])
  })

  it('preserva manifest.json MV3 con nativeMessaging y respeta el límite de 4 suggested_key', () => {
    const manifestPath = resolve(process.cwd(), 'extension/public/manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as {
      manifest_version: number
      permissions: string[]
      commands: Record<string, { suggested_key?: unknown; description: string }>
    }

    expect(manifest.manifest_version).toBe(3)
    expect(manifest.permissions).toContain('nativeMessaging')
    expect(manifest.permissions).toContain('sidePanel')
    expect(manifest.permissions).toContain('tabs')
    expect(manifest.permissions).toContain('tabGroups')
    expect(manifest.permissions).toContain('storage')

    const suggestedCount = Object.values(manifest.commands).filter(
      (cmd) => cmd.suggested_key !== undefined
    ).length
    expect(suggestedCount).toBeLessThanOrEqual(4)
    expect(manifest.commands['restore-all-profile-windows']).toBeDefined()
    expect(manifest.commands['open-profile-settings']).toBeDefined()
  })
})
