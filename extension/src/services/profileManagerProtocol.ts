import { z } from 'zod'

export const NATIVE_HOST_NAME = 'com.nexo.profile_manager'
export const PROFILE_MANAGER_STORAGE_KEY = 'nexo_profile_manager_v1'

export const PROFILE_WINDOW_MODES = ['unified', 'traditional', 'recovery'] as const
export type ProfileWindowMode = (typeof PROFILE_WINDOW_MODES)[number]

export const PROFILE_STARTUP_BEHAVIORS = ['keep_visible', 'apply_unified', 'traditional'] as const
export type ProfileStartupBehavior = (typeof PROFILE_STARTUP_BEHAVIORS)[number]

export const PROFILE_STATUSES = ['active', 'inactive', 'disconnected'] as const
export type ProfileConnectionStatus = (typeof PROFILE_STATUSES)[number]

export const PROFILE_COLOR_PRESETS = [
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#e11d48',
  '#0891b2',
  '#4f46e5',
  '#475569'
] as const

export const PROFILE_AVATAR_PRESETS = [
  { id: 'briefcase', label: 'Trabajo' },
  { id: 'user', label: 'Personal' },
  { id: 'code', label: 'Desarrollo' },
  { id: 'shield', label: 'Seguridad' },
  { id: 'globe', label: 'Navegación' },
  { id: 'star', label: 'Proyectos' },
  { id: 'layers', label: 'Operaciones' },
  { id: 'terminal', label: 'Consola' }
] as const

export const ChromeWindowDescriptorSchema = z.object({
  windowId: z.number().int(),
  focused: z.boolean(),
  state: z.string().max(32),
  left: z.number().int(),
  top: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
  tabCount: z.number().int().min(0),
  activeTabId: z.number().int().nullable().optional()
})

export type ChromeWindowDescriptor = z.infer<typeof ChromeWindowDescriptorSchema>

export const ProfilePublicViewSchema = z.object({
  installationId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
  name: z.string().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  avatar: z.string().min(1).max(24),
  order: z.number().int().min(0),
  tabCount: z.number().int().min(0),
  windowCount: z.number().int().min(0),
  boundWindowCount: z.number().int().min(0),
  hiddenWindowCount: z.number().int().min(0),
  status: z.enum(PROFILE_STATUSES),
  lastActiveTabId: z.number().int().nullable().optional(),
  lastSeenAtUtc: z.string()
})

export type ProfilePublicView = z.infer<typeof ProfilePublicViewSchema>

export const HostStateSnapshotSchema = z.object({
  hostVersion: z.string().max(32),
  connected: z.boolean(),
  pipeSecured: z.boolean(),
  enabled: z.boolean(),
  mode: z.enum(PROFILE_WINDOW_MODES),
  temporaryShowAll: z.boolean(),
  activeProfileId: z.string().nullable().optional(),
  startupBehavior: z.enum(PROFILE_STARTUP_BEHAVIORS),
  windowsAutostart: z.boolean(),
  hiddenWindowsTotal: z.number().int().min(0),
  lastRecoveryAtUtc: z.string().nullable().optional(),
  profiles: z.array(ProfilePublicViewSchema)
})

export type HostStateSnapshot = z.infer<typeof HostStateSnapshotSchema>

export const OutgoingEnvelopeSchema = z.object({
  type: z.string().min(1).max(48),
  requestId: z.string().nullable().optional(),
  ok: z.boolean(),
  code: z.string().max(64),
  message: z.string().max(400),
  snapshot: HostStateSnapshotSchema.nullable().optional()
})

export type OutgoingEnvelope = z.infer<typeof OutgoingEnvelopeSchema>

export const LocalProfileManagerPrefsSchema = z.object({
  version: z.literal(1),
  installationId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
  showTabCounters: z.boolean(),
  showCompactBarWhenUnregistered: z.boolean(),
  suggestedProfileName: z.string().max(40).optional()
})

export type LocalProfileManagerPrefs = z.infer<typeof LocalProfileManagerPrefsSchema>

export interface ProfileManagerRuntimeState {
  installationId: string
  extensionId: string
  nativeConnected: boolean
  nativeError: string | null
  snapshot: HostStateSnapshot | null
  localPrefs: LocalProfileManagerPrefs
}

export interface OutgoingHostCommand {
  type:
    | 'hello'
    | 'register_profile'
    | 'unregister_profile'
    | 'sync_state'
    | 'switch_profile'
    | 'set_mode'
    | 'show_all_temporarily'
    | 'restore_all_windows'
    | 'update_profile_meta'
    | 'reorder_profiles'
    | 'set_preferences'
    | 'get_status'
    | 'ping'
  requestId?: string
  installationId: string
  extensionId?: string
  extensionVersion?: string
  name?: string
  color?: string
  avatar?: string
  targetInstallationId?: string
  mode?: ProfileWindowMode
  enabled?: boolean
  startupBehavior?: ProfileStartupBehavior
  windowsAutostart?: boolean
  orderedInstallationIds?: string[]
  tabCount?: number
  activeTabId?: number | null
  isFocused?: boolean
  windows?: ChromeWindowDescriptor[]
}

export function generateInstallationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `inst_${crypto.randomUUID().replace(/-/g, '')}`
  }
  const randomPart = Math.random().toString(16).slice(2) + Date.now().toString(16)
  return `inst_${randomPart.slice(0, 32)}`
}

export function sanitizeProfileDisplayName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 40)
  return cleaned.length > 0 ? cleaned : 'Perfil'
}

export function isValidHexColor(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color)
}

export function parseHostEnvelope(raw: unknown): OutgoingEnvelope | null {
  const parsed = OutgoingEnvelopeSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export function createDefaultLocalProfilePrefs(installationId?: string): LocalProfileManagerPrefs {
  return {
    version: 1,
    installationId: installationId ?? generateInstallationId(),
    showTabCounters: true,
    showCompactBarWhenUnregistered: true
  }
}

export async function loadOrCreateLocalProfilePrefs(): Promise<LocalProfileManagerPrefs> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return createDefaultLocalProfilePrefs()
  }

  try {
    const raw = await chrome.storage.local.get<Record<string, unknown>>(PROFILE_MANAGER_STORAGE_KEY)
    const parsed = LocalProfileManagerPrefsSchema.safeParse(raw[PROFILE_MANAGER_STORAGE_KEY])
    if (parsed.success) {
      return parsed.data
    }

    const created = createDefaultLocalProfilePrefs()
    await chrome.storage.local.set({ [PROFILE_MANAGER_STORAGE_KEY]: created })
    return created
  } catch {
    return createDefaultLocalProfilePrefs()
  }
}

export async function saveLocalProfilePrefs(prefs: LocalProfileManagerPrefs): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return
  }
  await chrome.storage.local.set({
    [PROFILE_MANAGER_STORAGE_KEY]: prefs
  })
}

export function reorderProfileIds(
  orderedIds: string[],
  targetId: string,
  direction: 'up' | 'down'
): string[] {
  const index = orderedIds.indexOf(targetId)
  if (index < 0) return orderedIds
  const swapWith = direction === 'up' ? index - 1 : index + 1
  if (swapWith < 0 || swapWith >= orderedIds.length) return orderedIds
  const next = [...orderedIds]
  const tmp = next[index]
  next[index] = next[swapWith]
  next[swapWith] = tmp
  return next
}
