import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FileStorageAdapter } from '../../src/main/persistence/FileStorageAdapter'
import { ToolsService } from '../../src/main/tools/ToolsService'

describe('ToolsService — Biblioteca personal de Herramientas por perfil', () => {
  let tempDir = ''
  let storage: FileStorageAdapter
  let service: ToolsService

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'nexo-tools-test-'))
    storage = new FileStorageAdapter(tempDir)
    service = new ToolsService(storage)
  })

  afterEach(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it('inicializa las categorías base sugeridas para un perfil nuevo', async () => {
    await service.ensureLoaded('default')
    const library = service.getLibrary('default')

    expect(library.items).toEqual([])
    expect(library.categories.map((c) => c.name)).toEqual([
      'Inteligencia Artificial',
      'Mapas Mentales',
      'Programación',
      'Diseño',
      'Productividad'
    ])
  })

  it('permite crear, renombrar y eliminar categorías reasignando herramientas sin perderlas', async () => {
    await service.ensureLoaded('default')
    const created = await service.createCategory('default', {
      name: 'Automatización',
      color: '#0891b2'
    })
    expect(created.ok).toBe(true)
    expect(created.category?.name).toBe('Automatización')

    // Duplicado (insensible a mayúsculas)
    const duplicate = await service.createCategory('default', { name: 'automatización' })
    expect(duplicate.ok).toBe(false)

    // Renombrar
    const renamed = await service.updateCategory('default', {
      categoryId: created.category!.id,
      name: 'Workflows',
      color: '#7c3aed'
    })
    expect(renamed.ok).toBe(true)
    expect(renamed.category?.name).toBe('Workflows')

    // Guardar herramienta en esa categoría
    const addedTool = await service.addTool('default', {
      name: 'n8n',
      url: 'n8n.io',
      description: 'Automatización de flujos',
      categoryId: created.category!.id
    })
    expect(addedTool.ok).toBe(true)
    expect(addedTool.tool?.url).toBe('https://n8n.io/')
    expect(addedTool.tool?.favicon).toBe('https://n8n.io/favicon.ico')

    // Eliminar la categoría: la herramienta debe reasignarse a la primera categoría disponible
    const deleted = await service.deleteCategory('default', created.category!.id)
    expect(deleted.ok).toBe(true)

    const libraryAfter = service.getLibrary('default')
    expect(libraryAfter.categories.some((c) => c.id === created.category!.id)).toBe(false)
    expect(libraryAfter.items).toHaveLength(1)
    expect(libraryAfter.items[0]?.categoryId).toBe(libraryAfter.categories[0]?.id)
  })

  it('bloquea URLs peligrosas, previene duplicados y permite editar/eliminar herramientas', async () => {
    await service.ensureLoaded('default')
    const firstCatId = service.getLibrary('default').categories[0]!.id

    const blockedJs = await service.addTool('default', {
      name: 'Maliciosa',
      url: 'javascript:alert(1)',
      categoryId: firstCatId
    })
    expect(blockedJs.ok).toBe(false)

    const blockedFile = await service.addTool('default', {
      name: 'Local',
      url: 'file:///C:/Windows/win.ini',
      categoryId: firstCatId
    })
    expect(blockedFile.ok).toBe(false)

    const valid = await service.addTool('default', {
      name: 'Excalidraw',
      url: 'https://excalidraw.com/',
      description: 'Pizarra y mapas visuales',
      categoryId: firstCatId,
      favicon: 'https://excalidraw.com/apple-touch-icon.png'
    })
    expect(valid.ok).toBe(true)
    expect(valid.tool?.favicon).toBe('https://excalidraw.com/apple-touch-icon.png')

    const dup = await service.addTool('default', {
      name: 'Excalidraw 2',
      url: 'https://excalidraw.com/',
      categoryId: firstCatId
    })
    expect(dup.ok).toBe(false)

    const updated = await service.updateTool('default', {
      toolId: valid.tool!.id,
      name: 'Excalidraw Pro',
      description: 'Diagramas rápidos'
    })
    expect(updated.ok).toBe(true)
    expect(updated.tool?.name).toBe('Excalidraw Pro')

    const removed = await service.removeTool('default', valid.tool!.id)
    expect(removed.ok).toBe(true)
    expect(service.getLibrary('default').items).toHaveLength(0)
  })

  it('mantiene bibliotecas completamente aisladas entre perfiles y persiste en disco', async () => {
    await service.ensureLoaded('personal')
    await service.ensureLoaded('trabajo')

    const personalCat = service.getLibrary('personal').categories[0]!.id
    const trabajoCat = service.getLibrary('trabajo').categories[2]!.id

    await service.addTool('personal', {
      name: 'Midjourney',
      url: 'https://www.midjourney.com/',
      categoryId: personalCat
    })
    await service.addTool('trabajo', {
      name: 'Linear',
      url: 'https://linear.app/',
      categoryId: trabajoCat
    })

    // Recargar desde disco con una nueva instancia limpia
    const freshService = new ToolsService(storage)
    await freshService.ensureLoaded('personal')
    await freshService.ensureLoaded('trabajo')

    expect(freshService.getLibrary('personal').items.map((t) => t.name)).toEqual(['Midjourney'])
    expect(freshService.getLibrary('trabajo').items.map((t) => t.name)).toEqual(['Linear'])
  })

  it('exporta e importa bibliotecas entre perfiles fusionando categorías sin duplicados y filtrando URLs inseguras', async () => {
    await service.ensureLoaded('origen')
    const customCat = await service.createCategory('origen', {
      name: 'No-Code',
      color: '#0891b2'
    })
    const aiCat = service.getLibrary('origen').categories.find(
      (c) => c.name === 'Inteligencia Artificial'
    )!

    await service.addTool('origen', {
      name: 'Perplexity',
      url: 'https://www.perplexity.ai/',
      description: 'Buscador con IA',
      categoryId: aiCat.id
    })
    await service.addTool('origen', {
      name: 'Webflow',
      url: 'https://webflow.com/',
      description: 'Diseño web visual',
      categoryId: customCat.category!.id
    })

    const exported = await service.exportLibrary('origen')
    expect(exported.format).toBe('nexo-tools-library')
    expect(exported.version).toBe(1)
    expect(exported.items).toHaveLength(2)

    // Importar en un perfil destino distinto (simulando otro perfil u otro computador)
    const firstImport = await service.importLibrary('destino', exported)
    expect(firstImport.ok).toBe(true)
    expect(firstImport.importedToolsCount).toBe(2)
    expect(firstImport.createdCategoriesCount).toBe(1) // Solo "No-Code" es nueva; IA ya existía
    expect(firstImport.skippedDuplicatesCount).toBe(0)

    const destLib = service.getLibrary('destino')
    expect(destLib.categories.filter((c) => c.name === 'Inteligencia Artificial')).toHaveLength(1)
    expect(destLib.categories.some((c) => c.name === 'No-Code')).toBe(true)
    expect(destLib.items.map((t) => t.name).sort()).toEqual(['Perplexity', 'Webflow'])

    // Re-importar el mismo archivo no debe crear duplicados
    const secondImport = await service.importLibrary('destino', exported)
    expect(secondImport.ok).toBe(true)
    expect(secondImport.importedToolsCount).toBe(0)
    expect(secondImport.skippedDuplicatesCount).toBe(2)

    // Importar archivo con URL maliciosa debe omitirla de forma segura
    const dirtyImport = await service.importLibrary('destino', {
      format: 'nexo-tools-library',
      version: 1,
      categories: [{ name: 'Seguridad', color: '#dc2626' }],
      items: [
        { name: 'XSS', url: 'javascript:alert(1)', categoryName: 'Seguridad' },
        { name: 'Figma', url: 'https://www.figma.com/', categoryName: 'Diseño' }
      ]
    })
    expect(dirtyImport.ok).toBe(true)
    expect(dirtyImport.importedToolsCount).toBe(1)
    expect(dirtyImport.skippedInvalidCount).toBe(1)

    // Formato inválido debe rechazarse con error claro
    const invalidFormat = await service.importLibrary('destino', { cualquiera: true })
    expect(invalidFormat.ok).toBe(false)
  })

  it('reordena categorías y herramientas persistiendo el nuevo orden en disco', async () => {
    await service.ensureLoaded('orden')
    const initialCats = service.getLibrary('orden').categories
    expect(initialCats.length).toBeGreaterThanOrEqual(3)

    const firstCat = initialCats[0]
    const lastCat = initialCats[initialCats.length - 1]
    const movedCat = await service.reorderCategory('orden', {
      draggedCategoryId: lastCat.id,
      targetCategoryId: firstCat.id,
      position: 'before'
    })
    expect(movedCat.ok).toBe(true)

    const afterCatOrder = service.getLibrary('orden').categories
    expect(afterCatOrder[0].id).toBe(lastCat.id)
    expect(afterCatOrder.map((c) => c.order)).toEqual(afterCatOrder.map((_, idx) => idx))

    const t1 = await service.addTool('orden', {
      name: 'Uno',
      url: 'https://uno.example',
      categoryId: firstCat.id
    })
    const t2 = await service.addTool('orden', {
      name: 'Dos',
      url: 'https://dos.example',
      categoryId: firstCat.id
    })
    const t3 = await service.addTool('orden', {
      name: 'Tres',
      url: 'https://tres.example',
      categoryId: firstCat.id
    })
    expect(t1.ok && t2.ok && t3.ok).toBe(true)

    // Orden inicial: Tres, Dos, Uno
    const movedTool = await service.reorderTool('orden', {
      draggedToolId: t1.tool!.id,
      targetToolId: t3.tool!.id,
      position: 'before'
    })
    expect(movedTool.ok).toBe(true)
    expect(service.getLibrary('orden').items.map((t) => t.name)).toEqual(['Uno', 'Tres', 'Dos'])

    // Verificar persistencia al recargar desde disco
    const reloaded = new ToolsService(storage)
    await reloaded.ensureLoaded('orden')
    expect(reloaded.getLibrary('orden').categories[0].id).toBe(lastCat.id)
    expect(reloaded.getLibrary('orden').items.map((t) => t.name)).toEqual(['Uno', 'Tres', 'Dos'])
  })
})
