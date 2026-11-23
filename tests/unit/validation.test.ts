import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BOOKMARK_FOLDER,
  MANAGED_PERMISSIONS,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  WORKSPACE_ICONS
} from '@shared/constants'
import {
  accentColorSchema,
  addBookmarkPayloadSchema,
  bookmarkFolderSchema,
  bookmarkTitleSchema,
  chromeExtensionIdSchema,
  chromeProfileDirSchema,
  createProfilePayloadSchema,
  createTabGroupPayloadSchema,
  createWorkspacePayloadSchema,
  deleteTabGroupPayloadSchema,
  entityIdSchema,
  extensionIdSchema,
  groupIdSchema,
  groupNameSchema,
  historyQueryPayloadSchema,
  importChromeExtensionPayloadSchema,
  managedPermissionSchema,
  moveTabPayloadSchema,
  navigateTabPayloadSchema,
  openExtensionPopupPayloadSchema,
  overlayVisibleSchema,
  permissionDecisionSchema,
  profileIdSchema,
  profileNameSchema,
  respondPermissionPayloadSchema,
  searchEngineIdSchema,
  setPermissionRulePayloadSchema,
  sidebarUpdatePayloadSchema,
  tabIdSchema,
  themeModeSchema,
  toggleBookmarkPayloadSchema,
  toggleExtensionFlagPayloadSchema,
  updateBookmarkPayloadSchema,
  updateProfilePayloadSchema,
  updateTabGroupPayloadSchema,
  updateWorkspacePayloadSchema,
  viewportBoundsSchema,
  workspaceIconSchema,
  workspaceIdSchema,
  workspaceNameSchema
} from '@shared/validation'

describe('esquemas de validación Zod para IPC', () => {
  describe('tabIdSchema', () => {
    it('acepta identificadores válidos dentro del rango de longitud', () => {
      expect(tabIdSchema.safeParse('tab-1').success).toBe(true)
      expect(tabIdSchema.safeParse('a').success).toBe(true)
      expect(tabIdSchema.safeParse('x'.repeat(128)).success).toBe(true)
    })

    it('rechaza cadenas vacías, demasiado largas o tipos inválidos', () => {
      expect(tabIdSchema.safeParse('').success).toBe(false)
      expect(tabIdSchema.safeParse('x'.repeat(129)).success).toBe(false)
      expect(tabIdSchema.safeParse(123).success).toBe(false)
      expect(tabIdSchema.safeParse(null).success).toBe(false)
    })
  })

  describe('navigateTabPayloadSchema', () => {
    it('acepta payloads válidos con URL, búsqueda o entrada vacía', () => {
      expect(
        navigateTabPayloadSchema.safeParse({
          tabId: 'tab-1',
          input: 'https://example.com'
        }).success
      ).toBe(true)
      expect(
        navigateTabPayloadSchema.safeParse({
          tabId: 'tab-2',
          input: ''
        }).success
      ).toBe(true)
    })

    it('rechaza tabId inválido, entrada demasiado larga o campos faltantes', () => {
      expect(
        navigateTabPayloadSchema.safeParse({
          tabId: '',
          input: 'https://example.com'
        }).success
      ).toBe(false)
      expect(
        navigateTabPayloadSchema.safeParse({
          tabId: 'tab-1',
          input: 'a'.repeat(4097)
        }).success
      ).toBe(false)
      expect(
        navigateTabPayloadSchema.safeParse({
          tabId: 'tab-1'
        }).success
      ).toBe(false)
    })
  })

  describe('viewportBoundsSchema', () => {
    it('acepta coordenadas y dimensiones válidas', () => {
      expect(
        viewportBoundsSchema.safeParse({
          x: 0,
          y: 0,
          width: 1280,
          height: 720
        }).success
      ).toBe(true)
      expect(
        viewportBoundsSchema.safeParse({
          x: 248.5,
          y: 48,
          width: 20000,
          height: 20000
        }).success
      ).toBe(true)
    })

    it('rechaza valores negativos en cualquier eje o dimensión', () => {
      expect(
        viewportBoundsSchema.safeParse({ x: -1, y: 0, width: 800, height: 600 }).success
      ).toBe(false)
      expect(
        viewportBoundsSchema.safeParse({ x: 0, y: -10, width: 800, height: 600 }).success
      ).toBe(false)
      expect(
        viewportBoundsSchema.safeParse({ x: 0, y: 0, width: -5, height: 600 }).success
      ).toBe(false)
      expect(
        viewportBoundsSchema.safeParse({ x: 0, y: 0, width: 800, height: -1 }).success
      ).toBe(false)
    })

    it('rechaza NaN, Infinity, -Infinity y valores por encima del límite superior', () => {
      expect(
        viewportBoundsSchema.safeParse({ x: Number.NaN, y: 0, width: 800, height: 600 })
          .success
      ).toBe(false)
      expect(
        viewportBoundsSchema.safeParse({
          x: 0,
          y: Number.POSITIVE_INFINITY,
          width: 800,
          height: 600
        }).success
      ).toBe(false)
      expect(
        viewportBoundsSchema.safeParse({
          x: 0,
          y: 0,
          width: Number.NEGATIVE_INFINITY,
          height: 600
        }).success
      ).toBe(false)
      expect(
        viewportBoundsSchema.safeParse({ x: 0, y: 0, width: 20001, height: 600 }).success
      ).toBe(false)
    })
  })

  describe('themeModeSchema', () => {
    it('acepta únicamente light y dark', () => {
      expect(themeModeSchema.safeParse('light').success).toBe(true)
      expect(themeModeSchema.safeParse('dark').success).toBe(true)
    })

    it('rechaza modos no soportados o valores no textuales', () => {
      expect(themeModeSchema.safeParse('system').success).toBe(false)
      expect(themeModeSchema.safeParse('LIGHT').success).toBe(false)
      expect(themeModeSchema.safeParse('').success).toBe(false)
      expect(themeModeSchema.safeParse(undefined).success).toBe(false)
    })
  })

  describe('sidebarUpdatePayloadSchema', () => {
    it('acepta anchos dentro del rango permitido entre SIDEBAR_MIN_WIDTH y SIDEBAR_MAX_WIDTH', () => {
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: true,
          width: SIDEBAR_MIN_WIDTH
        }).success
      ).toBe(true)
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: false,
          width: SIDEBAR_MAX_WIDTH
        }).success
      ).toBe(true)
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: true,
          width: Math.round((SIDEBAR_MIN_WIDTH + SIDEBAR_MAX_WIDTH) / 2)
        }).success
      ).toBe(true)
    })

    it('rechaza anchos fuera de rango, no finitos o con isOpen inválido', () => {
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: true,
          width: SIDEBAR_MIN_WIDTH - 1
        }).success
      ).toBe(false)
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: true,
          width: SIDEBAR_MAX_WIDTH + 1
        }).success
      ).toBe(false)
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: true,
          width: Number.NaN
        }).success
      ).toBe(false)
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: true,
          width: Number.POSITIVE_INFINITY
        }).success
      ).toBe(false)
      expect(
        sidebarUpdatePayloadSchema.safeParse({
          isOpen: 'true',
          width: SIDEBAR_MIN_WIDTH
        }).success
      ).toBe(false)
    })
  })

  describe('profileIdSchema', () => {
    it('acepta identificadores seguros en minúsculas con guiones y guiones bajos', () => {
      expect(profileIdSchema.safeParse('default').success).toBe(true)
      expect(profileIdSchema.safeParse('prof-1234abcd').success).toBe(true)
      expect(profileIdSchema.safeParse('trabajo_1').success).toBe(true)
      expect(profileIdSchema.safeParse('a'.repeat(64)).success).toBe(true)
    })

    it('rechaza vacíos, rutas relativas, mayúsculas, espacios y longitudes mayores a 64', () => {
      expect(profileIdSchema.safeParse('').success).toBe(false)
      expect(profileIdSchema.safeParse('../escape').success).toBe(false)
      expect(profileIdSchema.safeParse('..\\escape').success).toBe(false)
      expect(profileIdSchema.safeParse('foo/bar').success).toBe(false)
      expect(profileIdSchema.safeParse('Trabajo').success).toBe(false)
      expect(profileIdSchema.safeParse('mi perfil').success).toBe(false)
      expect(profileIdSchema.safeParse('-invalido').success).toBe(false)
      expect(profileIdSchema.safeParse('_invalido').success).toBe(false)
      expect(profileIdSchema.safeParse('a'.repeat(65)).success).toBe(false)
      expect(profileIdSchema.safeParse(123).success).toBe(false)
    })
  })

  describe('profileNameSchema', () => {
    it('recorta espacios exteriores y acepta nombres válidos hasta 40 caracteres', () => {
      const trimmed = profileNameSchema.safeParse('  Trabajo diario  ')
      expect(trimmed.success).toBe(true)
      if (trimmed.success) {
        expect(trimmed.data).toBe('Trabajo diario')
      }

      const maxLen = profileNameSchema.safeParse(`  ${'a'.repeat(40)}  `)
      expect(maxLen.success).toBe(true)
      if (maxLen.success) {
        expect(maxLen.data).toBe('a'.repeat(40))
      }
    })

    it('rechaza vacíos, solo espacios y nombres mayores a 40 caracteres', () => {
      expect(profileNameSchema.safeParse('').success).toBe(false)
      expect(profileNameSchema.safeParse('     ').success).toBe(false)
      expect(profileNameSchema.safeParse('\t\n ').success).toBe(false)
      expect(profileNameSchema.safeParse('a'.repeat(41)).success).toBe(false)
      expect(profileNameSchema.safeParse(null).success).toBe(false)
    })
  })

  describe('accentColorSchema', () => {
    it('acepta colores hexadecimales de 6 dígitos en minúsculas o mayúsculas', () => {
      expect(accentColorSchema.safeParse('#2563eb').success).toBe(true)
      expect(accentColorSchema.safeParse('#AABBCC').success).toBe(true)
      expect(accentColorSchema.safeParse('#00ff99').success).toBe(true)
    })

    it('rechaza nombres de color, abreviaturas y hexadecimales inválidos', () => {
      expect(accentColorSchema.safeParse('blue').success).toBe(false)
      expect(accentColorSchema.safeParse('#fff').success).toBe(false)
      expect(accentColorSchema.safeParse('#12345g').success).toBe(false)
      expect(accentColorSchema.safeParse('2563eb').success).toBe(false)
      expect(accentColorSchema.safeParse('#12345678').success).toBe(false)
      expect(accentColorSchema.safeParse('').success).toBe(false)
    })
  })

  describe('searchEngineIdSchema', () => {
    it('acepta google, duckduckgo y bing', () => {
      expect(searchEngineIdSchema.safeParse('google').success).toBe(true)
      expect(searchEngineIdSchema.safeParse('duckduckgo').success).toBe(true)
      expect(searchEngineIdSchema.safeParse('bing').success).toBe(true)
    })

    it('rechaza motores no soportados o valores inválidos', () => {
      expect(searchEngineIdSchema.safeParse('yahoo').success).toBe(false)
      expect(searchEngineIdSchema.safeParse('GOOGLE').success).toBe(false)
      expect(searchEngineIdSchema.safeParse('').success).toBe(false)
      expect(searchEngineIdSchema.safeParse(null).success).toBe(false)
    })
  })

  describe('createProfilePayloadSchema', () => {
    it('acepta payload mínimo y payload completo recortando el nombre', () => {
      const minimal = createProfilePayloadSchema.safeParse({ name: '  Desarrollo  ' })
      expect(minimal.success).toBe(true)
      if (minimal.success) {
        expect(minimal.data.name).toBe('Desarrollo')
      }

      const full = createProfilePayloadSchema.safeParse({
        name: 'Trabajo',
        accentColor: '#059669',
        theme: 'dark',
        searchEngineId: 'duckduckgo'
      })
      expect(full.success).toBe(true)
    })

    it('rechaza nombre vacío o propiedades opcionales inválidas', () => {
      expect(createProfilePayloadSchema.safeParse({ name: '   ' }).success).toBe(false)
      expect(
        createProfilePayloadSchema.safeParse({ name: 'Trabajo', accentColor: 'green' })
          .success
      ).toBe(false)
      expect(
        createProfilePayloadSchema.safeParse({ name: 'Trabajo', theme: 'auto' }).success
      ).toBe(false)
      expect(
        createProfilePayloadSchema.safeParse({
          name: 'Trabajo',
          searchEngineId: 'ecosia'
        }).success
      ).toBe(false)
    })
  })

  describe('updateProfilePayloadSchema', () => {
    it('acepta actualizaciones parciales y completas con profileId válido', () => {
      expect(
        updateProfilePayloadSchema.safeParse({ profileId: 'default' }).success
      ).toBe(true)

      const full = updateProfilePayloadSchema.safeParse({
        profileId: 'prof-1234abcd',
        name: '  Personal Pro  ',
        accentColor: '#7c3aed',
        theme: 'dark',
        searchEngineId: 'bing'
      })
      expect(full.success).toBe(true)
      if (full.success) {
        expect(full.data.name).toBe('Personal Pro')
      }
    })

    it('rechaza profileId inválido o campos opcionales con formato incorrecto', () => {
      expect(
        updateProfilePayloadSchema.safeParse({ profileId: '../escape', name: 'Valido' })
          .success
      ).toBe(false)
      expect(
        updateProfilePayloadSchema.safeParse({ profileId: '', name: 'Valido' }).success
      ).toBe(false)
      expect(
        updateProfilePayloadSchema.safeParse({ profileId: 'default', name: '   ' })
          .success
      ).toBe(false)
      expect(
        updateProfilePayloadSchema.safeParse({
          profileId: 'default',
          accentColor: '#123'
        }).success
      ).toBe(false)
      expect(
        updateProfilePayloadSchema.safeParse({
          profileId: 'default',
          searchEngineId: 'startpage'
        }).success
      ).toBe(false)
    })
  })

  describe('overlayVisibleSchema', () => {
    it('acepta únicamente valores booleanos', () => {
      expect(overlayVisibleSchema.safeParse(true).success).toBe(true)
      expect(overlayVisibleSchema.safeParse(false).success).toBe(true)
    })

    it('rechaza valores no booleanos', () => {
      expect(overlayVisibleSchema.safeParse('true').success).toBe(false)
      expect(overlayVisibleSchema.safeParse(1).success).toBe(false)
      expect(overlayVisibleSchema.safeParse(0).success).toBe(false)
      expect(overlayVisibleSchema.safeParse(null).success).toBe(false)
      expect(overlayVisibleSchema.safeParse(undefined).success).toBe(false)
    })
  })

  describe('workspaceIdSchema y groupIdSchema', () => {
    it('aceptan identificadores seguros en minúsculas con guiones y guiones bajos', () => {
      expect(workspaceIdSchema.safeParse('workspace-general').success).toBe(true)
      expect(workspaceIdSchema.safeParse('ws_estudio_1').success).toBe(true)
      expect(workspaceIdSchema.safeParse('w'.repeat(64)).success).toBe(true)

      expect(groupIdSchema.safeParse('grp-docs-01').success).toBe(true)
      expect(groupIdSchema.safeParse('grupo_1').success).toBe(true)
      expect(groupIdSchema.safeParse('g'.repeat(64)).success).toBe(true)
    })

    it('rechazan vacíos, rutas relativas, espacios, mayúsculas y longitudes mayores a 64', () => {
      const invalidIds = [
        '',
        '../escape',
        'foo/bar',
        'con espacio',
        'Mayusculas',
        '-guion',
        '_guionbajo',
        'a'.repeat(65)
      ]

      for (const invalidId of invalidIds) {
        expect(workspaceIdSchema.safeParse(invalidId).success).toBe(false)
        expect(groupIdSchema.safeParse(invalidId).success).toBe(false)
      }
    })
  })

  describe('workspaceNameSchema y groupNameSchema', () => {
    it('recortan espacios exteriores y aceptan nombres hasta 32 caracteres', () => {
      const ws = workspaceNameSchema.safeParse('  Investigación  ')
      expect(ws.success).toBe(true)
      if (ws.success) {
        expect(ws.data).toBe('Investigación')
      }
      expect(workspaceNameSchema.safeParse('a'.repeat(32)).success).toBe(true)

      const grp = groupNameSchema.safeParse('  Documentación  ')
      expect(grp.success).toBe(true)
      if (grp.success) {
        expect(grp.data).toBe('Documentación')
      }
      expect(groupNameSchema.safeParse('g'.repeat(32)).success).toBe(true)
    })

    it('rechazan cadenas vacías, solo espacios y longitudes mayores a 32 caracteres', () => {
      const invalidNames = ['', '    ', '\t\n', 'x'.repeat(33)]
      for (const invalidName of invalidNames) {
        expect(workspaceNameSchema.safeParse(invalidName).success).toBe(false)
        expect(groupNameSchema.safeParse(invalidName).success).toBe(false)
      }
    })
  })

  describe('workspaceIconSchema', () => {
    it('acepta todos los iconos definidos en WORKSPACE_ICONS (incluyendo layers y code)', () => {
      expect(workspaceIconSchema.safeParse('layers').success).toBe(true)
      expect(workspaceIconSchema.safeParse('code').success).toBe(true)
      for (const icon of WORKSPACE_ICONS) {
        expect(workspaceIconSchema.safeParse(icon).success).toBe(true)
      }
    })

    it('rechaza iconos desconocidos o con formato incorrecto', () => {
      expect(workspaceIconSchema.safeParse('star').success).toBe(false)
      expect(workspaceIconSchema.safeParse('LAYERS').success).toBe(false)
      expect(workspaceIconSchema.safeParse('').success).toBe(false)
      expect(workspaceIconSchema.safeParse(null).success).toBe(false)
    })
  })

  describe('createWorkspacePayloadSchema y updateWorkspacePayloadSchema', () => {
    it('validan payloads válidos y recortan el nombre', () => {
      const created = createWorkspacePayloadSchema.safeParse({
        name: '  Backend  ',
        color: '#059669',
        icon: 'code'
      })
      expect(created.success).toBe(true)
      if (created.success) {
        expect(created.data.name).toBe('Backend')
      }

      expect(createWorkspacePayloadSchema.safeParse({ name: 'General' }).success).toBe(true)

      const updated = updateWorkspacePayloadSchema.safeParse({
        workspaceId: 'workspace-general',
        name: '  Principal  ',
        color: '#2563eb',
        icon: 'layers'
      })
      expect(updated.success).toBe(true)
      if (updated.success) {
        expect(updated.data.name).toBe('Principal')
      }
      expect(
        updateWorkspacePayloadSchema.safeParse({ workspaceId: 'workspace-general' }).success
      ).toBe(true)
    })

    it('rechazan payloads con identificadores, nombres, colores o iconos inválidos', () => {
      expect(createWorkspacePayloadSchema.safeParse({ name: '   ' }).success).toBe(false)
      expect(
        createWorkspacePayloadSchema.safeParse({ name: 'Dev', color: 'red' }).success
      ).toBe(false)
      expect(
        createWorkspacePayloadSchema.safeParse({ name: 'Dev', icon: 'desconocido' }).success
      ).toBe(false)

      expect(
        updateWorkspacePayloadSchema.safeParse({ workspaceId: '../evil', name: 'Ok' })
          .success
      ).toBe(false)
      expect(
        updateWorkspacePayloadSchema.safeParse({
          workspaceId: 'workspace-general',
          name: 'a'.repeat(33)
        }).success
      ).toBe(false)
      expect(
        updateWorkspacePayloadSchema.safeParse({
          workspaceId: 'workspace-general',
          icon: 'invalid-icon'
        }).success
      ).toBe(false)
    })
  })

  describe('createTabGroupPayloadSchema, updateTabGroupPayloadSchema y deleteTabGroupPayloadSchema', () => {
    it('validan creación, actualización y borrado de grupos de pestañas', () => {
      const created = createTabGroupPayloadSchema.safeParse({
        name: '  Referencias  ',
        color: '#7c3aed',
        tabId: 'tab-1'
      })
      expect(created.success).toBe(true)
      if (created.success) {
        expect(created.data.name).toBe('Referencias')
      }

      expect(
        updateTabGroupPayloadSchema.safeParse({
          groupId: 'grp-1',
          name: 'Documentación',
          color: '#0891b2',
          isCollapsed: true
        }).success
      ).toBe(true)

      expect(deleteTabGroupPayloadSchema.safeParse({ groupId: 'grp-1' }).success).toBe(true)
      expect(
        deleteTabGroupPayloadSchema.safeParse({ groupId: 'grp-1', closeTabs: true }).success
      ).toBe(true)
    })

    it('rechazan payloads inválidos en operaciones de grupo', () => {
      expect(createTabGroupPayloadSchema.safeParse({ name: '' }).success).toBe(false)
      expect(
        createTabGroupPayloadSchema.safeParse({ name: 'Docs', tabId: '' }).success
      ).toBe(false)
      expect(
        createTabGroupPayloadSchema.safeParse({ name: 'Docs', color: '#123' }).success
      ).toBe(false)

      expect(
        updateTabGroupPayloadSchema.safeParse({ groupId: '../grp', isCollapsed: true })
          .success
      ).toBe(false)
      expect(
        updateTabGroupPayloadSchema.safeParse({ groupId: 'grp-1', isCollapsed: 'si' })
          .success
      ).toBe(false)

      expect(deleteTabGroupPayloadSchema.safeParse({ groupId: '' }).success).toBe(false)
      expect(
        deleteTabGroupPayloadSchema.safeParse({ groupId: 'grp-1', closeTabs: 1 }).success
      ).toBe(false)
    })
  })

  describe('moveTabPayloadSchema', () => {
    it('acepta reordenamiento, fijado y cambio de grupo (incluyendo null para desagrupar)', () => {
      expect(moveTabPayloadSchema.safeParse({ tabId: 'tab-1' }).success).toBe(true)
      expect(
        moveTabPayloadSchema.safeParse({
          tabId: 'tab-1',
          targetPinned: true,
          targetGroupId: null,
          targetIndex: 0
        }).success
      ).toBe(true)
      expect(
        moveTabPayloadSchema.safeParse({
          tabId: 'tab-2',
          targetPinned: false,
          targetGroupId: 'grp-docs',
          targetIndex: 10000
        }).success
      ).toBe(true)
    })

    it('rechaza tabId vacío, targetGroupId inseguro o targetIndex fuera de rango/no entero', () => {
      expect(moveTabPayloadSchema.safeParse({ tabId: '' }).success).toBe(false)
      expect(
        moveTabPayloadSchema.safeParse({ tabId: 'tab-1', targetGroupId: '../evil' }).success
      ).toBe(false)
      expect(
        moveTabPayloadSchema.safeParse({ tabId: 'tab-1', targetIndex: -1 }).success
      ).toBe(false)
      expect(
        moveTabPayloadSchema.safeParse({ tabId: 'tab-1', targetIndex: 1.5 }).success
      ).toBe(false)
      expect(
        moveTabPayloadSchema.safeParse({ tabId: 'tab-1', targetIndex: 10001 }).success
      ).toBe(false)
      expect(
        moveTabPayloadSchema.safeParse({ tabId: 'tab-1', targetPinned: 'true' }).success
      ).toBe(false)
    })
  })

  describe('esquemas de extensiones e importador de Google Chrome', () => {
    describe('extensionIdSchema', () => {
      it('acepta identificadores seguros en minúsculas con guiones y guiones bajos', () => {
        expect(extensionIdSchema.safeParse('ext-1234abcd').success).toBe(true)
        expect(extensionIdSchema.safeParse('ublock_origin').success).toBe(true)
        expect(extensionIdSchema.safeParse('e'.repeat(64)).success).toBe(true)
      })

      it('rechaza rutas relativas, mayúsculas, espacios, vacíos y longitudes mayores a 64', () => {
        expect(extensionIdSchema.safeParse('').success).toBe(false)
        expect(extensionIdSchema.safeParse('../escape').success).toBe(false)
        expect(extensionIdSchema.safeParse('foo/bar').success).toBe(false)
        expect(extensionIdSchema.safeParse('ExtMayuscula').success).toBe(false)
        expect(extensionIdSchema.safeParse('ext con espacio').success).toBe(false)
        expect(extensionIdSchema.safeParse('-invalido').success).toBe(false)
        expect(extensionIdSchema.safeParse('e'.repeat(65)).success).toBe(false)
      })
    })

    describe('chromeProfileDirSchema', () => {
      it('acepta Default, Profile N y perfiles estándar de Chrome', () => {
        expect(chromeProfileDirSchema.safeParse('Default').success).toBe(true)
        expect(chromeProfileDirSchema.safeParse('Profile 1').success).toBe(true)
        expect(chromeProfileDirSchema.safeParse('Profile 12').success).toBe(true)
        expect(chromeProfileDirSchema.safeParse('Guest Profile').success).toBe(true)
        expect(chromeProfileDirSchema.safeParse('System Profile').success).toBe(true)
      })

      it('rechaza rutas relativas, formatos arbitrarios y cadenas vacías', () => {
        expect(chromeProfileDirSchema.safeParse('../Default').success).toBe(false)
        expect(chromeProfileDirSchema.safeParse('..\\Default').success).toBe(false)
        expect(chromeProfileDirSchema.safeParse('Profile abc').success).toBe(false)
        expect(chromeProfileDirSchema.safeParse('Profile 12345').success).toBe(false)
        expect(chromeProfileDirSchema.safeParse('default').success).toBe(false)
        expect(chromeProfileDirSchema.safeParse('').success).toBe(false)
      })
    })

    describe('chromeExtensionIdSchema', () => {
      it('acepta identificadores de 32 caracteres en el rango a-p', () => {
        expect(
          chromeExtensionIdSchema.safeParse('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa').success
        ).toBe(true)
        expect(
          chromeExtensionIdSchema.safeParse('abcdefghijklmnopabcdefghijklmnop').success
        ).toBe(true)
      })

      it('rechaza longitudes distintas a 32, letras q-z, mayúsculas y traversal', () => {
        expect(chromeExtensionIdSchema.safeParse('').success).toBe(false)
        expect(chromeExtensionIdSchema.safeParse('a'.repeat(31)).success).toBe(false)
        expect(chromeExtensionIdSchema.safeParse('a'.repeat(33)).success).toBe(false)
        expect(chromeExtensionIdSchema.safeParse('q'.repeat(32)).success).toBe(false)
        expect(chromeExtensionIdSchema.safeParse('z'.repeat(32)).success).toBe(false)
        expect(chromeExtensionIdSchema.safeParse('A'.repeat(32)).success).toBe(false)
        expect(
          chromeExtensionIdSchema.safeParse('../aaaaaaaaaaaaaaaaaaaaaaaaaaaaa').success
        ).toBe(false)
      })
    })

    describe('importChromeExtensionPayloadSchema', () => {
      it('acepta combinación válida de perfil e ID de extensión de Chrome', () => {
        expect(
          importChromeExtensionPayloadSchema.safeParse({
            chromeProfileDir: 'Profile 1',
            chromeExtensionId: 'abcdefghijklmnopabcdefghijklmnop'
          }).success
        ).toBe(true)
      })

      it('rechaza perfil o ID de extensión inválidos', () => {
        expect(
          importChromeExtensionPayloadSchema.safeParse({
            chromeProfileDir: '../Default',
            chromeExtensionId: 'abcdefghijklmnopabcdefghijklmnop'
          }).success
        ).toBe(false)
        expect(
          importChromeExtensionPayloadSchema.safeParse({
            chromeProfileDir: 'Default',
            chromeExtensionId: 'invalido-123'
          }).success
        ).toBe(false)
      })
    })

    describe('toggleExtensionFlagPayloadSchema', () => {
      it('acepta extensionId válido junto a valor booleano', () => {
        expect(
          toggleExtensionFlagPayloadSchema.safeParse({
            extensionId: 'ext-prueba-1',
            value: true
          }).success
        ).toBe(true)
        expect(
          toggleExtensionFlagPayloadSchema.safeParse({
            extensionId: 'ext-prueba-1',
            value: false
          }).success
        ).toBe(true)
      })

      it('rechaza extensionId inseguro o value no booleano', () => {
        expect(
          toggleExtensionFlagPayloadSchema.safeParse({
            extensionId: '../ext',
            value: true
          }).success
        ).toBe(false)
        expect(
          toggleExtensionFlagPayloadSchema.safeParse({
            extensionId: 'ext-prueba-1',
            value: 'true'
          }).success
        ).toBe(false)
      })
    })

    describe('openExtensionPopupPayloadSchema', () => {
      it('acepta extensionId válido y anchorRect dentro de viewportBoundsSchema', () => {
        expect(
          openExtensionPopupPayloadSchema.safeParse({
            extensionId: 'ext-prueba-1',
            anchorRect: { x: 900, y: 44, width: 32, height: 32 }
          }).success
        ).toBe(true)
      })

      it('rechaza extensionId inválido o anchorRect con coordenadas negativas o NaN', () => {
        expect(
          openExtensionPopupPayloadSchema.safeParse({
            extensionId: 'EXT-MAYUS',
            anchorRect: { x: 900, y: 44, width: 32, height: 32 }
          }).success
        ).toBe(false)
        expect(
          openExtensionPopupPayloadSchema.safeParse({
            extensionId: 'ext-prueba-1',
            anchorRect: { x: -10, y: 44, width: 32, height: 32 }
          }).success
        ).toBe(false)
        expect(
          openExtensionPopupPayloadSchema.safeParse({
            extensionId: 'ext-prueba-1',
            anchorRect: { x: Number.NaN, y: 44, width: 32, height: 32 }
          }).success
        ).toBe(false)
      })
    })
  })

  describe('esquemas de Fase 4 (historial, favoritos y permisos)', () => {
    describe('entityIdSchema', () => {
      it('acepta identificadores seguros en minúsculas con guiones y guiones bajos', () => {
        expect(entityIdSchema.safeParse('bm-1234abcd').success).toBe(true)
        expect(entityIdSchema.safeParse('hist_01').success).toBe(true)
        expect(entityIdSchema.safeParse('a'.repeat(64)).success).toBe(true)
      })

      it('rechaza vacíos, rutas relativas, mayúsculas, espacios y longitudes mayores a 64', () => {
        expect(entityIdSchema.safeParse('').success).toBe(false)
        expect(entityIdSchema.safeParse('../evil').success).toBe(false)
        expect(entityIdSchema.safeParse('Mayuscula').success).toBe(false)
        expect(entityIdSchema.safeParse('con espacio').success).toBe(false)
        expect(entityIdSchema.safeParse('-prefijo').success).toBe(false)
        expect(entityIdSchema.safeParse('a'.repeat(65)).success).toBe(false)
      })
    })

    describe('bookmarkTitleSchema y bookmarkFolderSchema', () => {
      it('recortan espacios exteriores y aceptan títulos hasta 200 y carpetas hasta 60 caracteres', () => {
        const title = bookmarkTitleSchema.safeParse('  Documentación oficial  ')
        expect(title.success).toBe(true)
        if (title.success) {
          expect(title.data).toBe('Documentación oficial')
        }
        expect(bookmarkTitleSchema.safeParse('t'.repeat(200)).success).toBe(true)

        const folder = bookmarkFolderSchema.safeParse(`  ${DEFAULT_BOOKMARK_FOLDER}  `)
        expect(folder.success).toBe(true)
        if (folder.success) {
          expect(folder.data).toBe(DEFAULT_BOOKMARK_FOLDER)
        }
        expect(bookmarkFolderSchema.safeParse('c'.repeat(60)).success).toBe(true)
      })

      it('rechazan vacíos, solo espacios y longitudes por encima del máximo', () => {
        expect(bookmarkTitleSchema.safeParse('').success).toBe(false)
        expect(bookmarkTitleSchema.safeParse('   ').success).toBe(false)
        expect(bookmarkTitleSchema.safeParse('t'.repeat(201)).success).toBe(false)

        expect(bookmarkFolderSchema.safeParse('').success).toBe(false)
        expect(bookmarkFolderSchema.safeParse('\t ').success).toBe(false)
        expect(bookmarkFolderSchema.safeParse('c'.repeat(61)).success).toBe(false)
      })
    })

    describe('managedPermissionSchema y permissionDecisionSchema', () => {
      it('aceptan únicamente permisos gestionados y decisiones allow/deny', () => {
        for (const permission of MANAGED_PERMISSIONS) {
          expect(managedPermissionSchema.safeParse(permission).success).toBe(true)
        }
        expect(permissionDecisionSchema.safeParse('allow').success).toBe(true)
        expect(permissionDecisionSchema.safeParse('deny').success).toBe(true)
      })

      it('rechazan permisos o decisiones no reconocidos', () => {
        expect(managedPermissionSchema.safeParse('camera').success).toBe(false)
        expect(managedPermissionSchema.safeParse('MEDIA').success).toBe(false)
        expect(managedPermissionSchema.safeParse('').success).toBe(false)

        expect(permissionDecisionSchema.safeParse('ask').success).toBe(false)
        expect(permissionDecisionSchema.safeParse('ALLOW').success).toBe(false)
        expect(permissionDecisionSchema.safeParse('').success).toBe(false)
      })
    })

    describe('historyQueryPayloadSchema', () => {
      it('acepta consulta opcional vacía o con query y limit válidos', () => {
        expect(historyQueryPayloadSchema.safeParse(undefined).success).toBe(true)
        expect(historyQueryPayloadSchema.safeParse({}).success).toBe(true)
        expect(
          historyQueryPayloadSchema.safeParse({ query: 'electron', limit: 100 }).success
        ).toBe(true)
        expect(historyQueryPayloadSchema.safeParse({ limit: 2000 }).success).toBe(true)
      })

      it('rechaza query > 256 o limit fuera de 1..2000 o no entero', () => {
        expect(
          historyQueryPayloadSchema.safeParse({ query: 'a'.repeat(257) }).success
        ).toBe(false)
        expect(historyQueryPayloadSchema.safeParse({ limit: 0 }).success).toBe(false)
        expect(historyQueryPayloadSchema.safeParse({ limit: 2001 }).success).toBe(false)
        expect(historyQueryPayloadSchema.safeParse({ limit: 12.5 }).success).toBe(false)
      })
    })

    describe('addBookmarkPayloadSchema, updateBookmarkPayloadSchema y toggleBookmarkPayloadSchema', () => {
      it('validan payloads válidos de favoritos', () => {
        const added = addBookmarkPayloadSchema.safeParse({
          title: '  GitHub  ',
          url: 'https://github.com/',
          favicon: 'https://github.com/favicon.ico',
          folder: '  Desarrollo  '
        })
        expect(added.success).toBe(true)
        if (added.success) {
          expect(added.data.title).toBe('GitHub')
          expect(added.data.folder).toBe('Desarrollo')
        }

        expect(
          addBookmarkPayloadSchema.safeParse({
            title: 'Sin carpeta',
            url: 'https://example.com',
            favicon: null
          }).success
        ).toBe(true)

        expect(
          updateBookmarkPayloadSchema.safeParse({
            bookmarkId: 'bm-1',
            title: 'Nuevo título',
            folder: 'Lecturas'
          }).success
        ).toBe(true)

        expect(
          toggleBookmarkPayloadSchema.safeParse({
            url: 'https://example.com',
            title: 'Ejemplo',
            favicon: null
          }).success
        ).toBe(true)
      })

      it('rechazan payloads inválidos de favoritos', () => {
        expect(
          addBookmarkPayloadSchema.safeParse({ title: '   ', url: 'https://example.com' })
            .success
        ).toBe(false)
        expect(
          addBookmarkPayloadSchema.safeParse({ title: 'Ok', url: '' }).success
        ).toBe(false)
        expect(
          updateBookmarkPayloadSchema.safeParse({ bookmarkId: '../bm', title: 'Ok' }).success
        ).toBe(false)
        expect(
          updateBookmarkPayloadSchema.safeParse({ bookmarkId: 'bm-1', folder: '' }).success
        ).toBe(false)
        expect(
          toggleBookmarkPayloadSchema.safeParse({ url: '', title: 'Ok' }).success
        ).toBe(false)
        expect(
          toggleBookmarkPayloadSchema.safeParse({
            url: 'https://example.com',
            title: 'x'.repeat(201)
          }).success
        ).toBe(false)
      })
    })

    describe('respondPermissionPayloadSchema y setPermissionRulePayloadSchema', () => {
      it('validan respuestas interactivas y reglas persistentes de permisos', () => {
        expect(
          respondPermissionPayloadSchema.safeParse({
            requestId: 'req-1234',
            decision: 'allow',
            remember: true
          }).success
        ).toBe(true)

        expect(
          setPermissionRulePayloadSchema.safeParse({
            origin: 'https://example.com',
            permission: 'notifications',
            decision: 'deny'
          }).success
        ).toBe(true)
      })

      it('rechazan payloads inválidos de permisos', () => {
        expect(
          respondPermissionPayloadSchema.safeParse({
            requestId: '../req',
            decision: 'allow',
            remember: true
          }).success
        ).toBe(false)
        expect(
          respondPermissionPayloadSchema.safeParse({
            requestId: 'req-1',
            decision: 'allow',
            remember: 'si'
          }).success
        ).toBe(false)

        expect(
          setPermissionRulePayloadSchema.safeParse({
            origin: '',
            permission: 'geolocation',
            decision: 'allow'
          }).success
        ).toBe(false)
        expect(
          setPermissionRulePayloadSchema.safeParse({
            origin: 'https://example.com',
            permission: 'midi',
            decision: 'allow'
          }).success
        ).toBe(false)
        expect(
          setPermissionRulePayloadSchema.safeParse({
            origin: 'https://example.com',
            permission: 'media',
            decision: 'prompt'
          }).success
        ).toBe(false)
      })
    })
  })
})
