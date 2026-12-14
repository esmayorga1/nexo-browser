import { describe, expect, it } from 'vitest'
import {
  buildActiveSessionBackup,
  exportFullExtensionBackupToJson,
  hasRecoverableSessionMismatch,
  importFullExtensionBackupFromJson
} from '../../extension/src/services/fullBackup'
import {
  getPreviousMruTabId,
  orderTabsByMru,
  recordMruActivation,
  removeMruTab
} from '../../extension/src/services/mruHistory'
import {
  exportDesktopProfileToPortableBackup,
  importPortableBackupToDesktopProfile
} from '../../src/main/persistence/fullBackupBridge'
import type { PersistedProfileSession } from '../../src/main/persistence/StoragePort'
import {
  addCategoryToLibrary,
  addToolToLibrary,
  createDefaultToolsLibrary,
  deleteCategoryFromLibrary,
  exportToolsLibraryToJson,
  importToolsLibraryFromJson,
  removeToolFromLibrary,
  reorderToolCategoryInLibrary,
  reorderToolInLibrary,
  updateToolInLibrary
} from '../../extension/src/services/toolsLibrary'
import {
  buildHiddenCollectionFromGroup,
  buildSnapshotsFromTabs,
  computeChromeMoveIndex,
  computeMemorySummary,
  createDefaultPersistedState,
  createWorkspaceRecord,
  deleteWorkspaceRecord,
  isTabEligibleForDiscard,
  updateWorkspaceRecord
} from '../../extension/src/services/workspacesAndCollections'
import type { LiveChromeGroup, LiveChromeTab } from '../../extension/src/types/extension'

function makeTab(overrides: Partial<LiveChromeTab> = {}): LiveChromeTab {
  return {
    id: 1,
    index: 0,
    windowId: 1,
    title: 'Notion',
    url: 'https://www.notion.so/',
    favicon: 'https://www.notion.so/favicon.ico',
    active: false,
    pinned: false,
    discarded: false,
    audible: false,
    groupId: -1,
    lastAccessed: Date.now(),
    ...overrides
  }
}

describe('Extensión Nexo — Espacios, colecciones ocultables y ahorro de memoria', () => {
  it('calcula correctamente elegibilidad de suspensión y protege activas, fijadas, con audio o internas', () => {
    const activeTab = makeTab({ id: 1, active: true })
    const pinnedTab = makeTab({ id: 2, pinned: true })
    const audibleTab = makeTab({ id: 3, audible: true })
    const internalTab = makeTab({ id: 4, url: 'chrome://extensions' })
    const discardedTab = makeTab({ id: 5, discarded: true })
    const sensitiveChatTab = makeTab({ id: 6, url: 'https://chatgpt.com/' })
    const eligibleTab = makeTab({ id: 7, url: 'https://developer.mozilla.org/es/' })

    expect(isTabEligibleForDiscard(activeTab)).toBe(false)
    expect(isTabEligibleForDiscard(pinnedTab)).toBe(false)
    expect(isTabEligibleForDiscard(audibleTab)).toBe(false)
    expect(isTabEligibleForDiscard(internalTab)).toBe(false)
    expect(isTabEligibleForDiscard(discardedTab)).toBe(false)
    expect(isTabEligibleForDiscard(sensitiveChatTab)).toBe(false)
    expect(isTabEligibleForDiscard(eligibleTab)).toBe(true)

    expect(
      computeMemorySummary([
        activeTab,
        pinnedTab,
        audibleTab,
        internalTab,
        discardedTab,
        sensitiveChatTab,
        eligibleTab
      ])
    ).toEqual({
      totalTabs: 7,
      activeInRam: 6,
      suspendedCount: 1,
      eligibleToSuspendCount: 1
    })
  })

  it('crea y elimina espacios evitando duplicados y protegiendo el último espacio', () => {
    const initial = createDefaultPersistedState(1000)
    expect(deleteWorkspaceRecord(initial, initial.activeWorkspaceId).ok).toBe(false)

    const created = createWorkspaceRecord(initial.workspaces, { name: 'Trabajo', color: '#059669' })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const duplicate = createWorkspaceRecord(created.workspaces, { name: ' trabajo ' })
    expect(duplicate.ok).toBe(false)

    const removed = deleteWorkspaceRecord(
      { ...initial, workspaces: created.workspaces },
      created.workspace.id
    )
    expect(removed.ok).toBe(true)
    if (removed.ok) {
      expect(removed.state.workspaces).toHaveLength(1)
    }

    const renamed = updateWorkspaceRecord(created.workspaces, {
      workspaceId: created.workspace.id,
      name: 'Proyectos',
      color: '#7c3aed'
    })
    expect(renamed.ok).toBe(true)
    if (renamed.ok) {
      expect(renamed.workspaces.find((w) => w.id === created.workspace.id)?.name).toBe('Proyectos')
    }
  })

  it('calcula correctamente el índice destino al reordenar pestañas con arrastrar y soltar', () => {
    // Mover índice 0 después de índice 2 -> queda en índice 2
    expect(computeChromeMoveIndex(0, 2, 'after')).toBe(2)
    // Mover índice 0 antes de índice 2 -> queda en índice 1
    expect(computeChromeMoveIndex(0, 2, 'before')).toBe(1)
    // Mover índice 3 antes de índice 1 -> queda en índice 1
    expect(computeChromeMoveIndex(3, 1, 'before')).toBe(1)
    // Mover índice 3 después de índice 1 -> queda en índice 2
    expect(computeChromeMoveIndex(3, 1, 'after')).toBe(2)
  })

  it('ordena pestañas por MRU y resuelve correctamente el salto rápido a la pestaña anterior', () => {
    let history: number[] = []
    history = recordMruActivation(history, 1)
    history = recordMruActivation(history, 2)
    history = recordMruActivation(history, 3)
    history = recordMruActivation(history, 1)
    expect(history).toEqual([1, 3, 2])

    const tabs: LiveChromeTab[] = [
      makeTab({ id: 1, index: 0, active: true, lastAccessed: 300 }),
      makeTab({ id: 2, index: 1, active: false, lastAccessed: 100 }),
      makeTab({ id: 3, index: 2, active: false, lastAccessed: 200 }),
      makeTab({ id: 4, index: 3, active: false, lastAccessed: 250 })
    ]

    const ordered = orderTabsByMru(tabs, history)
    expect(ordered.map((t) => t.id)).toEqual([1, 3, 2, 4])
    expect(getPreviousMruTabId(tabs, history)).toBe(3)

    const afterRemove = removeMruTab(history, 3)
    expect(getPreviousMruTabId(tabs.filter((t) => t.id !== 3), afterRemove)).toBe(2)
  })

  it('convierte grupos nativos en colecciones ocultas seguras y snapshots de espacio', () => {
    const group: LiveChromeGroup = {
      id: 10,
      windowId: 1,
      title: 'IA',
      color: 'purple',
      collapsed: false
    }
    const tabs: LiveChromeTab[] = [
      makeTab({ id: 1, groupId: 10, title: 'ChatGPT', url: 'https://chatgpt.com/' }),
      makeTab({ id: 2, groupId: 10, title: 'Chrome Settings', url: 'chrome://settings' }),
      makeTab({ id: 3, pinned: true, title: 'Gmail', url: 'https://mail.google.com/' })
    ]

    const hidden = buildHiddenCollectionFromGroup('workspace-general', group, tabs.slice(0, 2))
    expect(hidden).not.toBeNull()
    expect(hidden?.name).toBe('IA')
    expect(hidden?.tabs).toHaveLength(1)
    expect(hidden?.tabs[0].url).toBe('https://chatgpt.com/')

    // También permite ocultar una colección que solo contiene una pestaña nueva (chrome://newtab)
    const hiddenNewTab = buildHiddenCollectionFromGroup('workspace-general', group, [
      makeTab({ id: 9, groupId: 10, title: 'Nueva pestaña', url: 'chrome://newtab/' })
    ])
    expect(hiddenNewTab).not.toBeNull()
    expect(hiddenNewTab?.tabs).toEqual([{ title: 'Nueva pestaña', url: '', favicon: null }])

    const snapshots = buildSnapshotsFromTabs(tabs, [group])
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0].groupName).toBe('IA')
    expect(snapshots[0].groupColor).toBe('purple')
  })
})

describe('Extensión Nexo — Biblioteca de Herramientas y compatibilidad JSON con Nexo Desktop', () => {
  it('soporta CRUD, bloquea protocolos inseguros y exporta/importa JSON compatible', () => {
    let lib = createDefaultToolsLibrary(1000)
    const catRes = addCategoryToLibrary(lib, { name: 'Automatización', color: '#0891b2' })
    expect(catRes.ok).toBe(true)
    if (!catRes.ok) return
    lib = catRes.library

    // Bloquea javascript: y file:
    expect(
      addToolToLibrary(lib, {
        name: 'XSS',
        url: 'javascript:alert(1)',
        categoryId: catRes.category.id
      }).ok
    ).toBe(false)

    // Añade herramienta válida normalizando https:// y favicon automático
    const addRes = addToolToLibrary(lib, {
      name: 'ChatGPT',
      url: 'chatgpt.com',
      description: 'Asistente IA',
      categoryId: catRes.category.id
    })
    expect(addRes.ok).toBe(true)
    if (!addRes.ok) return
    lib = addRes.library
    expect(addRes.tool.url).toBe('https://chatgpt.com/')
    expect(addRes.tool.favicon).toBe('https://chatgpt.com/favicon.ico')

    // Actualización y eliminación de categoría con reubicación
    const updRes = updateToolInLibrary(lib, {
      toolId: addRes.tool.id,
      name: 'ChatGPT Plus'
    })
    expect(updRes.ok).toBe(true)
    if (!updRes.ok) return
    lib = updRes.library

    const exportedJson = exportToolsLibraryToJson(lib)
    expect(exportedJson).toContain('"format": "nexo-tools-library"')

    // Importar en una biblioteca limpia y verificar deduplicación
    const freshLib = createDefaultToolsLibrary(2000)
    const import1 = importToolsLibraryFromJson(freshLib, exportedJson)
    expect(import1.ok).toBe(true)
    if (!import1.ok) return
    expect(import1.importedItems).toBe(1)
    expect(import1.importedCategories).toBe(1)

    const import2 = importToolsLibraryFromJson(import1.library, exportedJson)
    expect(import2.ok).toBe(true)
    if (!import2.ok) return
    expect(import2.importedItems).toBe(0)
    expect(import2.skippedDuplicates).toBe(1)

    // Eliminar categoría mueve sus herramientas a la primera categoría
    const delCat = deleteCategoryFromLibrary(lib, catRes.category.id)
    expect(delCat.ok).toBe(true)
    if (delCat.ok) {
      expect(delCat.library.items[0].categoryId).toBe(delCat.library.categories[0].id)
      const afterRemove = removeToolFromLibrary(delCat.library, addRes.tool.id)
      expect(afterRemove.items).toHaveLength(0)
    }
  })

  it('reordena herramientas en la biblioteca antes y después de un elemento destino', () => {
    let lib = createDefaultToolsLibrary(1000)
    const catId = lib.categories[0].id
    const a = addToolToLibrary(lib, { name: 'Alpha', url: 'https://alpha.example', categoryId: catId })
    if (!a.ok) throw new Error('expected ok')
    lib = a.library
    const b = addToolToLibrary(lib, { name: 'Beta', url: 'https://beta.example', categoryId: catId })
    if (!b.ok) throw new Error('expected ok')
    lib = b.library
    const c = addToolToLibrary(lib, { name: 'Gamma', url: 'https://gamma.example', categoryId: catId })
    if (!c.ok) throw new Error('expected ok')
    lib = c.library

    // Orden inicial (más nueva primero): Gamma, Beta, Alpha
    expect(lib.items.map((i) => i.name)).toEqual(['Gamma', 'Beta', 'Alpha'])

    // Mover Alpha antes de Gamma
    lib = reorderToolInLibrary(lib, a.tool.id, c.tool.id, 'before')
    expect(lib.items.map((i) => i.name)).toEqual(['Alpha', 'Gamma', 'Beta'])

    // Mover Alpha después de Beta
    lib = reorderToolInLibrary(lib, a.tool.id, b.tool.id, 'after')
    expect(lib.items.map((i) => i.name)).toEqual(['Gamma', 'Beta', 'Alpha'])

    // Reordenar categorías y verificar actualización de order
    const firstCat = lib.categories[0]
    const lastCat = lib.categories[lib.categories.length - 1]
    lib = reorderToolCategoryInLibrary(lib, lastCat.id, firstCat.id, 'before')
    expect(lib.categories[0].id).toBe(lastCat.id)
    expect(lib.categories.map((cat) => cat.order)).toEqual(lib.categories.map((_, idx) => idx))
  })
})

describe('Respaldo completo bidireccional — Extensión Nexo ↔ Nexo Desktop', () => {
  it('evita sobrescribir el respaldo de sesión cuando Chrome arranca solo con Nueva pestaña y detecta recuperación', () => {
    const emptyStartupTabs: LiveChromeTab[] = [
      makeTab({ id: 1, active: true, title: 'Nueva pestaña', url: 'chrome://newtab/' })
    ]
    expect(buildActiveSessionBackup('workspace-general', 'General', emptyStartupTabs, [])).toBeNull()

    const realTabs: LiveChromeTab[] = [
      makeTab({ id: 1, pinned: true, title: 'Gmail', url: 'https://mail.google.com/' }),
      makeTab({ id: 2, groupId: 10, title: 'Notion', url: 'https://www.notion.so/' })
    ]
    const groups: LiveChromeGroup[] = [
      { id: 10, windowId: 1, title: 'Trabajo', color: 'blue', collapsed: false }
    ]

    const backup = buildActiveSessionBackup('workspace-general', 'General', realTabs, groups, 5000)
    expect(backup).not.toBeNull()
    expect(backup?.pinnedTabs).toHaveLength(1)
    expect(backup?.tabs[0].groupName).toBe('Trabajo')

    expect(hasRecoverableSessionMismatch(emptyStartupTabs, backup)).toBe(true)
    expect(hasRecoverableSessionMismatch(realTabs, backup)).toBe(false)
  })

  it('exporta desde Nexo Desktop, importa en Extensión y reimporta en Nexo Desktop conservando espacios, colecciones ocultas, fijadas y herramientas', () => {
    const desktopSession: PersistedProfileSession = {
      activeWorkspaceId: 'ws-general',
      workspaces: [
        {
          id: 'ws-general',
          name: 'General',
          color: '#2563eb',
          icon: 'layers',
          activeTabId: 't1',
          createdAt: 100
        },
        {
          id: 'ws-dev',
          name: 'Dev',
          color: '#7c3aed',
          icon: 'code',
          activeTabId: 't4',
          createdAt: 200
        }
      ],
      groups: [
        {
          id: 'g-ia',
          workspaceId: 'ws-general',
          name: 'IA',
          color: '#7c3aed',
          isCollapsed: false,
          isHidden: false,
          order: 0,
          createdAt: 110
        },
        {
          id: 'g-oculta',
          workspaceId: 'ws-general',
          name: 'Lectura',
          color: '#059669',
          isCollapsed: true,
          isHidden: true,
          order: 1,
          createdAt: 120
        }
      ],
      tabs: [
        {
          id: 't0',
          workspaceId: 'ws-general',
          groupId: null,
          title: 'Gmail',
          url: 'https://mail.google.com/',
          favicon: null,
          isPinned: true,
          order: 0,
          createdAt: 101
        },
        {
          id: 't1',
          workspaceId: 'ws-general',
          groupId: 'g-ia',
          title: 'ChatGPT',
          url: 'https://chatgpt.com/',
          favicon: null,
          isPinned: false,
          order: 1,
          createdAt: 102
        },
        {
          id: 't2',
          workspaceId: 'ws-general',
          groupId: 'g-oculta',
          title: 'MDN',
          url: 'https://developer.mozilla.org/',
          favicon: null,
          isPinned: false,
          order: 2,
          createdAt: 103
        },
        {
          id: 't4',
          workspaceId: 'ws-dev',
          groupId: null,
          title: 'GitHub',
          url: 'https://github.com/',
          favicon: null,
          isPinned: false,
          order: 0,
          createdAt: 201
        }
      ]
    }

    let tools = createDefaultToolsLibrary(1000)
    const added = addToolToLibrary(tools, {
      name: 'Notion',
      url: 'https://www.notion.so/',
      categoryId: tools.categories[0].id
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    tools = added.library

    // 1. Nexo Desktop -> JSON portable
    const portableFromDesktop = exportDesktopProfileToPortableBackup(desktopSession, tools, {
      theme: 'dark',
      autoSuspendMinutes: 15
    })
    expect(portableFromDesktop.format).toBe('nexo-extension-backup')
    expect(portableFromDesktop.hiddenCollections).toHaveLength(1)
    expect(portableFromDesktop.hiddenCollections[0].name).toBe('Lectura')
    expect(portableFromDesktop.lastSessionBackup?.pinnedTabs).toHaveLength(1)

    // 2. JSON portable -> Extensión Nexo (Chrome/Edge/Brave)
    const extImported = importFullExtensionBackupFromJson(JSON.stringify(portableFromDesktop))
    expect(extImported.ok).toBe(true)
    if (!extImported.ok) return
    expect(extImported.state.workspaces).toHaveLength(2)
    expect(extImported.state.hiddenCollections).toHaveLength(1)
    expect(extImported.state.tools.items).toHaveLength(1)
    expect(extImported.state.settings.theme).toBe('dark')

    // 3. Extensión Nexo -> JSON portable -> Nexo Desktop (roundtrip completo)
    const reExportedJson = exportFullExtensionBackupToJson(extImported.state)
    const backToDesktop = importPortableBackupToDesktopProfile(reExportedJson)
    expect(backToDesktop.ok).toBe(true)
    if (!backToDesktop.ok) return

    expect(backToDesktop.data.session.workspaces).toHaveLength(2)
    expect(backToDesktop.data.session.groups.some((g) => g.name === 'IA' && !g.isHidden)).toBe(true)
    expect(backToDesktop.data.session.groups.some((g) => g.name === 'Lectura' && g.isHidden)).toBe(
      true
    )
    expect(backToDesktop.data.session.tabs.some((t) => t.isPinned && t.url === 'https://mail.google.com/')).toBe(
      true
    )
    expect(backToDesktop.data.session.tabs.some((t) => t.url === 'https://github.com/')).toBe(true)
    expect(backToDesktop.data.settings).toEqual({ theme: 'dark', autoSuspendMinutes: 15 })
  })
})
