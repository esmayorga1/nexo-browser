import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TabSwitcherItem, TabSwitcherState } from '@shared/types'
import {
  computeSwitcherColumns,
  moveSwitcherIndex,
  TabSwitcherController
} from '../../src/main/tabs/TabSwitcherController'

function makeItem(id: string, title: string): TabSwitcherItem {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    favicon: null,
    thumbnailDataUrl: null,
    groupName: null,
    groupColor: null,
    isPinned: false,
    isInternal: false,
    isPendingRestore: false
  }
}

describe('TabSwitcherController (Ctrl+Tab estilo Alt+Tab)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('calcula correctamente el número de columnas según cantidad de pestañas', () => {
    expect(computeSwitcherColumns(1)).toBe(1)
    expect(computeSwitcherColumns(2)).toBe(2)
    expect(computeSwitcherColumns(3)).toBe(3)
    expect(computeSwitcherColumns(4)).toBe(4)
    expect(computeSwitcherColumns(9)).toBe(4)
  })

  it('navega correctamente con Tab, Shift+Tab y flechas en cuadrícula', () => {
    // 6 tarjetas en 4 columnas:
    // Fila 0: [0, 1, 2, 3]
    // Fila 1: [4, 5]
    expect(moveSwitcherIndex(0, 6, 4, 'next')).toBe(1)
    expect(moveSwitcherIndex(0, 6, 4, 'prev')).toBe(5)
    expect(moveSwitcherIndex(1, 6, 4, 'down')).toBe(5)
    expect(moveSwitcherIndex(3, 6, 4, 'down')).toBe(5) // fila parcial -> última tarjeta
    expect(moveSwitcherIndex(5, 6, 4, 'down')).toBe(1) // vuelve a fila 0 misma columna
    expect(moveSwitcherIndex(5, 6, 4, 'up')).toBe(1)
    expect(moveSwitcherIndex(1, 6, 4, 'up')).toBe(5)
    expect(moveSwitcherIndex(2, 6, 4, 'up')).toBe(5)
  })

  it('cambia inmediatamente a la última pestaña usada (MRU) en toque rápido sin abrir overlay', () => {
    const items = [makeItem('tab-a', 'Actual'), makeItem('tab-b', 'Última'), makeItem('tab-c', 'Anterior')]
    const activated: string[] = []
    const emitted: TabSwitcherState[] = []
    const overlayChanges: boolean[] = []

    const controller = new TabSwitcherController({
      getMruItems: () => items,
      captureTabThumbnail: async () => null,
      activateTab: (id) => activated.push(id),
      closeTab: () => {},
      setSwitcherOverlayVisible: (visible) => overlayChanges.push(visible),
      focusChrome: () => {},
      emitState: (state) => emitted.push(state),
      holdDelayMs: 150
    })

    controller.handleStep('next')
    expect(controller.isActive()).toBe(true)
    expect(controller.isVisible()).toBe(false)

    // Soltar Ctrl a los 60ms (toque rápido)
    vi.advanceTimersByTime(60)
    controller.handleModifierRelease()

    expect(controller.isActive()).toBe(false)
    expect(overlayChanges).toEqual([])
    expect(emitted).toEqual([])
    expect(activated).toEqual(['tab-b'])
  })

  it('abre el selector visual si se mantiene Ctrl sostenido y permite moverse con flechas y Tab', async () => {
    const items = [
      makeItem('tab-1', 'Gemini'),
      makeItem('tab-2', 'ChatGPT'),
      makeItem('tab-3', 'Notion'),
      makeItem('tab-4', 'GitHub'),
      makeItem('tab-5', 'Docs')
    ]
    const activated: string[] = []
    const emitted: TabSwitcherState[] = []
    const overlayChanges: boolean[] = []
    const focusChrome = vi.fn()

    const controller = new TabSwitcherController({
      getMruItems: () => items,
      captureTabThumbnail: async () => 'data:image/jpeg;base64,abc',
      activateTab: (id) => activated.push(id),
      closeTab: () => {},
      setSwitcherOverlayVisible: (visible) => overlayChanges.push(visible),
      focusChrome,
      emitState: (state) => emitted.push(state),
      holdDelayMs: 150
    })

    controller.handleStep('next') // selecciona índice 1 (ChatGPT)
    vi.advanceTimersByTime(150)
    await Promise.resolve()

    expect(controller.isVisible()).toBe(true)
    expect(overlayChanges).toEqual([true])
    expect(focusChrome).toHaveBeenCalledTimes(1)
    expect(emitted[emitted.length - 1]?.selectedIndex).toBe(1)

    // Mover hacia abajo (de índice 1 en 4 cols -> índice 4, última tarjeta de fila 2)
    expect(controller.handleArrow('down')).toBe(true)
    expect(emitted[emitted.length - 1]?.selectedIndex).toBe(4)

    // Retroceder con Shift+Tab -> índice 3 (GitHub)
    controller.handleStep('prev')
    expect(emitted[emitted.length - 1]?.selectedIndex).toBe(3)

    // Soltar Ctrl -> confirma GitHub y cierra overlay
    controller.handleModifierRelease()
    expect(controller.isActive()).toBe(false)
    expect(overlayChanges).toEqual([true, false])
    expect(emitted[emitted.length - 1]?.isOpen).toBe(false)
    expect(activated).toEqual(['tab-4'])
  })

  it('abre el selector de inmediato si se pulsa Tab dos veces rápido manteniendo Ctrl', () => {
    const items = [makeItem('a', 'A'), makeItem('b', 'B'), makeItem('c', 'C')]
    const emitted: TabSwitcherState[] = []

    const controller = new TabSwitcherController({
      getMruItems: () => items,
      captureTabThumbnail: async () => null,
      activateTab: () => {},
      closeTab: () => {},
      setSwitcherOverlayVisible: () => {},
      focusChrome: () => {},
      emitState: (state) => emitted.push(state),
      holdDelayMs: 150
    })

    controller.handleStep('next') // armed, idx 1
    vi.advanceTimersByTime(40)
    controller.handleStep('next') // abre inmediato, idx 2

    expect(controller.isVisible()).toBe(true)
    expect(emitted[emitted.length - 1]?.selectedIndex).toBe(2)
  })

  it('permite cancelar con Escape sin cambiar de pestaña y cerrar pestañas desde el selector', () => {
    const items = [makeItem('a', 'A'), makeItem('b', 'B'), makeItem('c', 'C')]
    const activated: string[] = []
    const closed: string[] = []
    const emitted: TabSwitcherState[] = []

    const controller = new TabSwitcherController({
      getMruItems: () => items,
      captureTabThumbnail: async () => null,
      activateTab: (id) => activated.push(id),
      closeTab: (id) => closed.push(id),
      setSwitcherOverlayVisible: () => {},
      focusChrome: () => {},
      emitState: (state) => emitted.push(state),
      holdDelayMs: 150
    })

    controller.handleStep('next')
    vi.advanceTimersByTime(150)

    controller.closeTabFromSwitcher('b')
    expect(closed).toEqual(['b'])
    expect(emitted[emitted.length - 1]?.items.map((item) => item.id)).toEqual(['a', 'c'])

    expect(controller.handleEscape()).toBe(true)
    expect(controller.isActive()).toBe(false)
    expect(activated).toEqual([])
  })

  it('permite elegir una pestaña con clic directo (selectAndCommit)', () => {
    const items = [makeItem('a', 'A'), makeItem('b', 'B'), makeItem('c', 'C')]
    const activated: string[] = []

    const controller = new TabSwitcherController({
      getMruItems: () => items,
      captureTabThumbnail: async () => null,
      activateTab: (id) => activated.push(id),
      closeTab: () => {},
      setSwitcherOverlayVisible: () => {},
      focusChrome: () => {},
      emitState: () => {},
      holdDelayMs: 150
    })

    controller.handleStep('next')
    vi.advanceTimersByTime(150)
    controller.selectAndCommit('c')

    expect(controller.isActive()).toBe(false)
    expect(activated).toEqual(['c'])
  })
})
