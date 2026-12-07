import { randomUUID } from 'node:crypto'
import { ALLOWED_REMOTE_PROTOCOLS } from '@shared/constants'
import type {
  ManagedPermissionType,
  PendingPermissionRequest,
  PermissionRule,
  RespondPermissionPayload,
  SetPermissionRulePayload
} from '@shared/types'
import type { ProfileStoragePort } from '../persistence/StoragePort'

const PERMISSION_PROMPT_TIMEOUT_MS = 30_000

interface QueuedPermissionRequest {
  request: PendingPermissionRequest
  callback: (granted: boolean) => void
  timer: ReturnType<typeof setTimeout>
}

export function normalizePermissionOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return null
  }
  try {
    const parsed = new URL(rawUrl)
    if (!ALLOWED_REMOTE_PROTOCOLS.has(parsed.protocol)) {
      return null
    }
    return parsed.origin
  } catch {
    return null
  }
}

function mapElectronPermission(
  rawPermission: string
): ManagedPermissionType | 'clipboard-write-auto' | 'storage-access-https' | null {
  switch (rawPermission) {
    case 'media':
    case 'mediaKeySystem':
    case 'audioCapture':
    case 'videoCapture':
      return 'media'
    case 'geolocation':
      return 'geolocation'
    case 'notifications':
      return 'notifications'
    case 'clipboard-read':
      return 'clipboard-read'
    case 'clipboard-sanitized-write':
      return 'clipboard-write-auto'
    case 'storage-access':
    case 'top-level-storage-access':
      return 'storage-access-https'
    case 'fullscreen':
      return 'fullscreen'
    default:
      return null
  }
}

/**
 * Gestiona permisos web por perfil y origen bajo política deny-by-default:
 * - Solo permite orígenes http:// y https://.
 * - Persiste reglas recordadas por perfil en permissions.json.
 * - Encola solicitudes interactivas con timeout automático de seguridad (30 s).
 */
export class PermissionService {
  private readonly rulesByProfile = new Map<string, PermissionRule[]>()
  private readonly loadedProfiles = new Set<string>()
  private readonly pendingByProfile = new Map<string, QueuedPermissionRequest[]>()

  constructor(
    private readonly storage: ProfileStoragePort,
    private readonly onStateChanged?: () => void
  ) {}

  public async ensureLoaded(profileId: string): Promise<void> {
    if (this.loadedProfiles.has(profileId)) {
      return
    }
    const stored = await this.storage.loadProfilePermissions(profileId)
    const normalized: PermissionRule[] = []
    for (const rule of stored) {
      const origin = normalizePermissionOrigin(rule.origin)
      if (origin) {
        normalized.push({ ...rule, origin })
      }
    }
    this.rulesByProfile.set(profileId, normalized)
    this.loadedProfiles.add(profileId)
  }

  public listRules(profileId: string): PermissionRule[] {
    const rules = this.rulesByProfile.get(profileId) ?? []
    return rules.map((rule) => ({ ...rule }))
  }

  public async setRule(
    profileId: string,
    payload: SetPermissionRulePayload
  ): Promise<void> {
    await this.ensureLoaded(profileId)

    const origin = normalizePermissionOrigin(payload.origin)
    if (!origin) {
      throw new Error('El origen del permiso debe usar protocolo http:// o https://.')
    }

    const rules = this.getOrCreateRules(profileId)
    const existing = rules.find(
      (rule) => rule.origin === origin && rule.permission === payload.permission
    )

    if (existing) {
      existing.decision = payload.decision
      existing.updatedAt = Date.now()
    } else {
      rules.push({
        id: this.generateRuleId(rules),
        origin,
        permission: payload.permission,
        decision: payload.decision,
        updatedAt: Date.now()
      })
    }

    await this.storage.saveProfilePermissions(profileId, rules)
    this.onStateChanged?.()
  }

  public async removeRule(profileId: string, ruleId: string): Promise<void> {
    await this.ensureLoaded(profileId)

    const rules = this.rulesByProfile.get(profileId)
    if (!rules) {
      return
    }

    const index = rules.findIndex((rule) => rule.id === ruleId)
    if (index === -1) {
      return
    }

    rules.splice(index, 1)
    await this.storage.saveProfilePermissions(profileId, rules)
    this.onStateChanged?.()
  }

  public getPendingRequestForProfile(profileId: string): PendingPermissionRequest | null {
    const queue = this.pendingByProfile.get(profileId)
    if (!queue || queue.length === 0) {
      return null
    }
    return { ...queue[0].request }
  }

  /**
   * Comprobación síncrona para setPermissionCheckHandler de Electron.
   */
  public checkPermission(
    profileId: string,
    rawPermission: string,
    rawOrigin: string | undefined
  ): boolean {
    const origin = normalizePermissionOrigin(rawOrigin)
    if (!origin) {
      return false
    }

    const mapped = mapElectronPermission(rawPermission)
    if (!mapped) {
      return false
    }

    if (mapped === 'clipboard-write-auto') {
      return true
    }

    if (mapped === 'storage-access-https') {
      return origin.startsWith('https://')
    }

    const rule = this.findRule(profileId, origin, mapped)
    if (rule) {
      return rule.decision === 'allow'
    }

    return mapped === 'fullscreen'
  }

  /**
   * Gestión asíncrona para setPermissionRequestHandler de Electron.
   */
  public handlePermissionRequest(
    profileId: string,
    rawPermission: string,
    rawOrigin: string | undefined,
    callback: (granted: boolean) => void
  ): void {
    const origin = normalizePermissionOrigin(rawOrigin)
    if (!origin) {
      callback(false)
      return
    }

    const mapped = mapElectronPermission(rawPermission)
    if (!mapped) {
      callback(false)
      return
    }

    if (mapped === 'clipboard-write-auto') {
      callback(true)
      return
    }

    if (mapped === 'storage-access-https') {
      callback(origin.startsWith('https://'))
      return
    }

    const rule = this.findRule(profileId, origin, mapped)
    if (rule) {
      callback(rule.decision === 'allow')
      return
    }

    if (mapped === 'fullscreen') {
      callback(true)
      return
    }

    const queue = this.getOrCreatePendingQueue(profileId)
    const requestId = `perm-${randomUUID().slice(0, 8)}`

    const request: PendingPermissionRequest = {
      requestId,
      profileId,
      origin,
      permission: mapped,
      requestedAt: Date.now()
    }

    const timer = setTimeout(() => {
      this.resolveQueuedById(profileId, requestId, false)
    }, PERMISSION_PROMPT_TIMEOUT_MS)

    queue.push({ request, callback, timer })
    this.onStateChanged?.()
  }

  public async respondToRequest(
    profileId: string,
    payload: RespondPermissionPayload
  ): Promise<void> {
    const queue = this.pendingByProfile.get(profileId)
    if (!queue) {
      return
    }

    const index = queue.findIndex((item) => item.request.requestId === payload.requestId)
    if (index === -1) {
      return
    }

    const [entry] = queue.splice(index, 1)
    clearTimeout(entry.timer)

    const granted = payload.decision === 'allow'
    entry.callback(granted)

    if (payload.remember) {
      await this.setRule(profileId, {
        origin: entry.request.origin,
        permission: entry.request.permission,
        decision: payload.decision
      })

      // Resolver también otras solicitudes idénticas ya encoladas para el mismo origen y permiso
      for (let i = queue.length - 1; i >= 0; i--) {
        const queued = queue[i]
        if (
          queued.request.origin === entry.request.origin &&
          queued.request.permission === entry.request.permission
        ) {
          clearTimeout(queued.timer)
          queue.splice(i, 1)
          queued.callback(granted)
        }
      }
    }

    this.onStateChanged?.()
  }

  public unloadProfile(profileId: string): void {
    const queue = this.pendingByProfile.get(profileId)
    if (queue) {
      for (const entry of queue) {
        clearTimeout(entry.timer)
        entry.callback(false)
      }
      queue.length = 0
    }
    this.pendingByProfile.delete(profileId)
    this.rulesByProfile.delete(profileId)
    this.loadedProfiles.delete(profileId)
  }

  private resolveQueuedById(profileId: string, requestId: string, granted: boolean): void {
    const queue = this.pendingByProfile.get(profileId)
    if (!queue) {
      return
    }
    const index = queue.findIndex((item) => item.request.requestId === requestId)
    if (index === -1) {
      return
    }
    const [entry] = queue.splice(index, 1)
    clearTimeout(entry.timer)
    entry.callback(granted)
    this.onStateChanged?.()
  }

  private findRule(
    profileId: string,
    origin: string,
    permission: ManagedPermissionType
  ): PermissionRule | undefined {
    const rules = this.rulesByProfile.get(profileId)
    return rules?.find((rule) => rule.origin === origin && rule.permission === permission)
  }

  private getOrCreateRules(profileId: string): PermissionRule[] {
    let rules = this.rulesByProfile.get(profileId)
    if (!rules) {
      rules = []
      this.rulesByProfile.set(profileId, rules)
    }
    return rules
  }

  private getOrCreatePendingQueue(profileId: string): QueuedPermissionRequest[] {
    let queue = this.pendingByProfile.get(profileId)
    if (!queue) {
      queue = []
      this.pendingByProfile.set(profileId, queue)
    }
    return queue
  }

  private generateRuleId(existing: PermissionRule[]): string {
    let candidate = `permr-${randomUUID().slice(0, 8)}`
    while (existing.some((rule) => rule.id === candidate)) {
      candidate = `permr-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }
}
