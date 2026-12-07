import { MAX_FAVORITE_SHORTCUTS_TOTAL } from './favorites'
import { z } from 'zod'
import {
  MANAGED_PERMISSIONS,
  MAX_QUICK_LINKS_PER_PROFILE,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDE_PANEL_MAX_WIDTH,
  SIDE_PANEL_MIN_WIDTH,
  WORKSPACE_ICONS
} from './constants'
import type { ViewportBounds } from './types'

export const tabIdSchema = z.string().min(1).max(128)

export const entityIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Identificador inválido.')

export const profileIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Identificador de perfil inválido.')

export const workspaceIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Identificador de espacio de trabajo inválido.')

export const groupIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Identificador de grupo inválido.')

export const extensionIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Identificador de extensión inválido.')

export const chromeProfileDirSchema = z
  .string()
  .regex(
    /^(Default|Profile [0-9]{1,4}|Guest Profile|System Profile)$/,
    'Directorio de perfil de Google Chrome inválido.'
  )

export const chromeExtensionIdSchema = z
  .string()
  .regex(/^[a-p]{32}$/, 'Identificador de extensión de Chrome Web Store inválido.')

export const profileNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre del perfil no puede estar vacío.')
  .max(40, 'El nombre del perfil no puede superar 40 caracteres.')

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre del espacio no puede estar vacío.')
  .max(32, 'El nombre del espacio no puede superar 32 caracteres.')

export const groupNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre del grupo no puede estar vacío.')
  .max(32, 'El nombre del grupo no puede superar 32 caracteres.')

export const bookmarkTitleSchema = z
  .string()
  .trim()
  .min(1, 'El título del favorito no puede estar vacío.')
  .max(200, 'El título del favorito es demasiado largo.')

export const bookmarkFolderSchema = z
  .string()
  .trim()
  .min(1, 'El nombre de la carpeta no puede estar vacío.')
  .max(60, 'El nombre de la carpeta no puede superar 60 caracteres.')

export const accentColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color de acento hexadecimal inválido.')

export const searchEngineIdSchema = z.enum(['google', 'duckduckgo', 'bing'])

export const workspaceIconSchema = z.enum(WORKSPACE_ICONS)

export const themeModeSchema = z.enum(['light', 'dark'])

export const managedPermissionSchema = z.enum(MANAGED_PERMISSIONS)

export const permissionDecisionSchema = z.enum(['allow', 'deny'])

export const overlayVisibleSchema = z.boolean()

export const createProfilePayloadSchema = z.object({
  name: profileNameSchema,
  accentColor: accentColorSchema.optional(),
  theme: themeModeSchema.optional(),
  searchEngineId: searchEngineIdSchema.optional()
})

export const updateProfilePayloadSchema = z.object({
  profileId: profileIdSchema,
  name: profileNameSchema.optional(),
  accentColor: accentColorSchema.optional(),
  theme: themeModeSchema.optional(),
  searchEngineId: searchEngineIdSchema.optional()
})

export const createWorkspacePayloadSchema = z.object({
  name: workspaceNameSchema,
  color: accentColorSchema.optional(),
  icon: workspaceIconSchema.optional()
})

export const updateWorkspacePayloadSchema = z.object({
  workspaceId: workspaceIdSchema,
  name: workspaceNameSchema.optional(),
  color: accentColorSchema.optional(),
  icon: workspaceIconSchema.optional()
})

export const createTabGroupPayloadSchema = z.object({
  name: groupNameSchema,
  color: accentColorSchema.optional(),
  tabId: tabIdSchema.optional()
})

export const updateTabGroupPayloadSchema = z.object({
  groupId: groupIdSchema,
  name: groupNameSchema.optional(),
  color: accentColorSchema.optional(),
  isCollapsed: z.boolean().optional(),
  isHidden: z.boolean().optional()
})

export const deleteTabGroupPayloadSchema = z.object({
  groupId: groupIdSchema,
  closeTabs: z.boolean().optional()
})

export const moveTabPayloadSchema = z.object({
  tabId: tabIdSchema,
  targetPinned: z.boolean().optional(),
  targetGroupId: groupIdSchema.nullable().optional(),
  targetIndex: z.number().int().min(0).max(10000).optional(),
  favoriteId: entityIdSchema.nullable().optional()
})

export const createTabPayloadSchema = z
  .object({
    url: z.string().max(4096).optional(),
    activate: z.boolean().optional(),
    groupId: groupIdSchema.nullable().optional(),
    isPinned: z.boolean().optional()
  })
  .optional()

export const navigateTabPayloadSchema = z.object({
  tabId: tabIdSchema.optional(),
  input: z.string().max(4096)
})

export const viewportBoundsSchema = z.object({
  x: z.number().finite().min(0).max(20000),
  y: z.number().finite().min(0).max(20000),
  width: z.number().finite().min(0).max(20000),
  height: z.number().finite().min(0).max(20000)
})

export const sidebarUpdatePayloadSchema = z.object({
  isOpen: z.boolean(),
  width: z.number().finite().min(SIDEBAR_MIN_WIDTH).max(SIDEBAR_MAX_WIDTH)
})

export const importChromeExtensionPayloadSchema = z.object({
  chromeProfileDir: chromeProfileDirSchema,
  chromeExtensionId: chromeExtensionIdSchema
})

export const toggleExtensionFlagPayloadSchema = z.object({
  extensionId: extensionIdSchema,
  value: z.boolean()
})

export const openExtensionPopupPayloadSchema = z.object({
  extensionId: extensionIdSchema,
  anchorRect: viewportBoundsSchema
})

export const historyQueryPayloadSchema = z
  .object({
    query: z.string().max(256).optional(),
    limit: z.number().int().min(1).max(2000).optional()
  })
  .optional()

export const addBookmarkPayloadSchema = z.object({
  title: bookmarkTitleSchema,
  url: z.string().min(1).max(4096),
  favicon: z.string().max(4096).nullable().optional(),
  folder: bookmarkFolderSchema.optional()
})

export const updateBookmarkPayloadSchema = z.object({
  bookmarkId: entityIdSchema,
  title: bookmarkTitleSchema.optional(),
  folder: bookmarkFolderSchema.optional()
})

export const toggleBookmarkPayloadSchema = z.object({
  url: z.string().min(1).max(4096),
  title: z.string().max(200),
  favicon: z.string().max(4096).nullable().optional()
})

export const respondPermissionPayloadSchema = z.object({
  requestId: entityIdSchema,
  decision: permissionDecisionSchema,
  remember: z.boolean()
})

export const setPermissionRulePayloadSchema = z.object({
  origin: z.string().min(1).max(512),
  permission: managedPermissionSchema,
  decision: permissionDecisionSchema
})

export const autoSuspendMinutesSchema = z
  .number()
  .int()
  .refine((value) => value === 0 || (value >= 5 && value <= 240), {
    message: 'El tiempo de auto-suspensión debe ser 0 (desactivado) o entre 5 y 240 minutos.'
  })

export const suspendInactivePayloadSchema = z
  .object({
    includeHiddenGroupsOnly: z.boolean().optional()
  })
  .optional()

export const sidePanelTogglePayloadSchema = z.boolean().optional()

export const sidePanelWidthSchema = z
  .number()
  .finite()
  .min(SIDE_PANEL_MIN_WIDTH)
  .max(SIDE_PANEL_MAX_WIDTH)

export const sidePanelNavigatePayloadSchema = z.object({
  input: z.string().trim().min(1).max(4096)
})

export const toolCategoryNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre de la categoría no puede estar vacío.')
  .max(48, 'El nombre de la categoría no puede superar 48 caracteres.')

export const toolNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre de la herramienta no puede estar vacío.')
  .max(120, 'El nombre de la herramienta no puede superar 120 caracteres.')

export const toolDescriptionSchema = z
  .string()
  .trim()
  .max(300, 'La descripción no puede superar 300 caracteres.')

export const createToolCategoryPayloadSchema = z.object({
  name: toolCategoryNameSchema,
  color: accentColorSchema.optional()
})

export const updateToolCategoryPayloadSchema = z.object({
  categoryId: entityIdSchema,
  name: toolCategoryNameSchema.optional(),
  color: accentColorSchema.optional()
})

export const reorderToolCategoryPayloadSchema = z.object({
  draggedCategoryId: entityIdSchema,
  targetCategoryId: entityIdSchema,
  position: z.enum(['before', 'after'])
})

export const addToolPayloadSchema = z.object({
  name: toolNameSchema,
  url: z.string().trim().min(1).max(4096),
  description: toolDescriptionSchema.optional(),
  categoryId: entityIdSchema,
  favicon: z.string().max(4096).nullable().optional()
})

export const updateToolPayloadSchema = z.object({
  toolId: entityIdSchema,
  name: toolNameSchema.optional(),
  url: z.string().trim().min(1).max(4096).optional(),
  description: toolDescriptionSchema.optional(),
  categoryId: entityIdSchema.optional(),
  favicon: z.string().max(4096).nullable().optional()
})

export const reorderToolPayloadSchema = z.object({
  draggedToolId: entityIdSchema,
  targetToolId: entityIdSchema,
  position: z.enum(['before', 'after'])
})

export const toolsExportFileSchema = z.object({
  format: z.literal('nexo-tools-library'),
  version: z.literal(1),
  exportedAt: z.number().finite().nonnegative().optional(),
  categories: z
    .array(
      z.object({
        id: z.string().min(1).max(128).optional(),
        name: toolCategoryNameSchema,
        color: accentColorSchema.optional()
      })
    )
    .max(200),
  items: z
    .array(
      z.object({
        name: toolNameSchema,
        url: z.string().trim().min(1).max(4096),
        description: toolDescriptionSchema.optional().default(''),
        categoryId: z.string().min(1).max(128).optional(),
        categoryName: toolCategoryNameSchema.optional(),
        favicon: z.string().max(4096).nullable().optional()
      })
    )
    .max(2000)
})

export const quickLinkItemSchema = z.object({
  id: entityIdSchema,
  name: z
    .string()
    .trim()
    .min(1, 'El nombre del acceso rápido no puede estar vacío.')
    .max(60, 'El nombre del acceso rápido no puede superar 60 caracteres.'),
  description: z
    .string()
    .trim()
    .max(80, 'La descripción no puede superar 80 caracteres.'),
  url: z.string().trim().min(1).max(4096),
  color: accentColorSchema,
  favicon: z.string().max(4096).nullable()
})

export const quickLinksListSchema = z
  .array(quickLinkItemSchema)
  .max(MAX_QUICK_LINKS_PER_PROFILE)

export const favoriteTitleSchema = z
  .string()
  .trim()
  .min(1, 'El nombre del favorito no puede estar vacío.')
  .max(60, 'El nombre del favorito no puede superar 60 caracteres.')

export const favoriteShortcutSchema = z.object({
  id: entityIdSchema,
  title: favoriteTitleSchema,
  url: z.string().trim().min(1).max(4096),
  favicon: z.string().max(4096).nullable(),
  color: accentColorSchema.optional(),
  workspaceId: workspaceIdSchema.optional()
})

export const favoritesListSchema = z
  .array(favoriteShortcutSchema)
  .max(MAX_FAVORITE_SHORTCUTS_TOTAL)

export const addFavoritePayloadSchema = z.object({
  title: favoriteTitleSchema,
  url: z.string().trim().min(1).max(4096),
  favicon: z.string().max(4096).nullable().optional(),
  color: accentColorSchema.optional(),
  workspaceId: workspaceIdSchema.optional()
})

export const updateFavoritePayloadSchema = z.object({
  favoriteId: entityIdSchema,
  title: favoriteTitleSchema.optional(),
  url: z.string().trim().min(1).max(4096).optional(),
  favicon: z.string().max(4096).nullable().optional(),
  color: accentColorSchema.optional()
})

export const reorderFavoritePayloadSchema = z.object({
  draggedFavoriteId: entityIdSchema,
  targetFavoriteId: entityIdSchema,
  position: z.enum(['before', 'after'])
})

export const openFavoritePayloadSchema = z.object({
  favoriteId: entityIdSchema,
  forceNewTab: z.boolean().optional()
})

export const clearBrowsingDataPayloadSchema = z.object({
  cache: z.boolean(),
  cookies: z.boolean(),
  siteStorage: z.boolean(),
  history: z.boolean()
})

export const devToolsFocusConsoleSchema = z.boolean().optional()

export function clampViewportBounds(
  bounds: ViewportBounds,
  contentWidth: number,
  contentHeight: number
): ViewportBounds {
  const safeContentW = Math.max(0, Math.floor(contentWidth))
  const safeContentH = Math.max(0, Math.floor(contentHeight))

  const x = Math.min(safeContentW, Math.max(0, Math.round(bounds.x)))
  const y = Math.min(safeContentH, Math.max(0, Math.round(bounds.y)))
  const width = Math.min(safeContentW - x, Math.max(0, Math.round(bounds.width)))
  const height = Math.min(safeContentH - y, Math.max(0, Math.round(bounds.height)))

  return { x, y, width, height }
}
