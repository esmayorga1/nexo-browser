import type { TabSwitcherItem, TabSwitcherState } from '@shared/types'

export type TabSwitcherArrowDirection = 'left' | 'right' | 'up' | 'down'

const HOLD_OPEN_DELAY_MS = 150

export interface TabSwitcherDependencies {
  getMruItems: () => TabSwitcherItem[]
  captureTabThumbnail: (tabId: string) => Promise<string | null>
  activateTab: (tabId: string) => void
  closeTab: (tabId: string) => void
  setSwitcherOverlayVisible: (visible: boolean) => void
  focusChrome: () => void
  emitState: (state: TabSwitcherState) => void
  holdDelayMs?: number
}

/**
 * Calcula el número de columnas de la cuadrícula estilo Alt+Tab de Windows
 * según la cantidad de pestañas abiertas (máximo 4 columnas por fila).
 */
export function computeSwitcherColumns(itemCount: number): number {
  if (itemCount <= 1) return 1
  if (itemCount === 2) return 2
  if (itemCount === 3) return 3
  return 4
}

/**
 * Calcula el siguiente índice seleccionado al desplazarse con Tab o flechas
 * dentro de la cuadrícula del selector visual de pestañas.
 */
export function moveSwitcherIndex(
  currentIndex: number,
  itemCount: number,
  columns: number,
  direction: 'next' | 'prev' | TabSwitcherArrowDirection
): number {
  if (itemCount <= 1) {
    return 0
  }

  const safeIndex = Math.max(0, Math.min(itemCount - 1, currentIndex))
  const safeCols = Math.max(1, columns)

  switch (direction) {
    case 'next':
    case 'right':
      return (safeIndex + 1) % itemCount
    case 'prev':
    case 'left':
      return (safeIndex - 1 + itemCount) % itemCount
    case 'down': {
      const currentRow = Math.floor(safeIndex / safeCols)
      const lastRow = Math.floor((itemCount - 1) / safeCols)
      if (currentRow < lastRow) {
        return Math.min(itemCount - 1, safeIndex + safeCols)
      }
      return safeIndex % safeCols
    }
    case 'up': {
      if (safeIndex - safeCols >= 0) {
        return safeIndex - safeCols
      }
      const col = safeIndex % safeCols
      const lastRow = Math.floor((itemCount - 1) / safeCols)
      return Math.min(itemCount - 1, lastRow * safeCols + col)
    }
  }
}

const CLOSED_STATE: TabSwitcherState = {
  isOpen: false,
  items: [],
  selectedIndex: 0,
  columns: 1,
  backdropDataUrl: null
}

/**
 * Controla la experiencia Ctrl+Tab estilo Alt+Tab de Windows:
 * - Pulsación rápida (soltar Ctrl antes del umbral): alterna al instante a la última pestaña usada (MRU).
 * - Mantener Ctrl sostenido o pulsar Tab varias veces: muestra la cuadrícula visual con miniaturas reales
 *   y permite moverse con Tab, Shift+Tab, flechas o mouse hasta soltar Ctrl.
 */
export class TabSwitcherController {
  private mode: 'idle' | 'armed' | 'visible' = 'idle'
  private items: TabSwitcherItem[] = []
  private selectedIndex = 0
  private backdropDataUrl: string | null = null
  private holdTimer: ReturnType<typeof setTimeout> | null = null
  private sessionSeq = 0

  constructor(private readonly deps: TabSwitcherDependencies) {}

  public isActive(): boolean {
    return this.mode !== 'idle'
  }

  public isVisible(): boolean {
    return this.mode === 'visible'
  }

  public handleStep(direction: 'next' | 'prev'): void {
    if (this.mode === 'idle') {
      const mruItems = this.deps.getMruItems()
      if (mruItems.length <= 1) {
        return
      }

      this.sessionSeq += 1
      const currentSession = this.sessionSeq
      this.items = mruItems.map((item) => ({ ...item }))
      this.selectedIndex = direction === 'next' ? 1 : this.items.length - 1
      this.backdropDataUrl = this.items[0]?.thumbnailDataUrl ?? null
      this.mode = 'armed'

      // Capturar miniatura fresca de la pestaña activa actual mientras aún está montada
      const activeItem = this.items[0]
      if (activeItem && !activeItem.isInternal) {
        void this.deps
          .captureTabThumbnail(activeItem.id)
          .then((freshDataUrl) => {
            if (!freshDataUrl || this.sessionSeq !== currentSession || this.mode === 'idle') {
              return
            }
            this.backdropDataUrl = freshDataUrl
            const targetItem = this.items.find((entry) => entry.id === activeItem.id)
            if (targetItem) {
              targetItem.thumbnailDataUrl = freshDataUrl
            }
            if (this.mode === 'visible') {
              this.emitCurrentState()
            }
          })
          .catch(() => {
            // Mantener la miniatura en caché o el respaldo visual
          })
      }

      const delayMs = this.deps.holdDelayMs ?? HOLD_OPEN_DELAY_MS
      this.clearHoldTimer()
      this.holdTimer = setTimeout(() => {
        this.holdTimer = null
        if (this.mode === 'armed' && this.sessionSeq === currentSession) {
          this.openVisualOverlay()
        }
      }, delayMs)
      return
    }

    const columns = computeSwitcherColumns(this.items.length)
    this.selectedIndex = moveSwitcherIndex(
      this.selectedIndex,
      this.items.length,
      columns,
      direction
    )

    if (this.mode === 'armed') {
      this.clearHoldTimer()
      this.openVisualOverlay()
      return
    }

    this.emitCurrentState()
  }

  public handleArrow(direction: TabSwitcherArrowDirection): boolean {
    if (this.mode === 'idle' || this.items.length <= 1) {
      return false
    }

    const columns = computeSwitcherColumns(this.items.length)
    this.selectedIndex = moveSwitcherIndex(
      this.selectedIndex,
      this.items.length,
      columns,
      direction
    )

    if (this.mode === 'armed') {
      this.clearHoldTimer()
      this.openVisualOverlay()
      return true
    }

    this.emitCurrentState()
    return true
  }

  public handleModifierRelease(): void {
    if (this.mode === 'idle') {
      return
    }
    this.commit()
  }

  public handleEnter(): boolean {
    if (this.mode !== 'visible') {
      return false
    }
    this.commit()
    return true
  }

  public handleEscape(): boolean {
    if (this.mode === 'idle') {
      return false
    }
    this.cancel()
    return true
  }

  public selectAndCommit(tabId: string): void {
    if (this.mode === 'idle') {
      return
    }
    const index = this.items.findIndex((item) => item.id === tabId)
    if (index !== -1) {
      this.selectedIndex = index
    }
    this.commit()
  }

  public closeTabFromSwitcher(tabId: string): void {
    if (this.mode === 'idle') {
      return
    }

    const idx = this.items.findIndex((item) => item.id === tabId)
    if (idx === -1) {
      return
    }

    this.deps.closeTab(tabId)
    this.items.splice(idx, 1)

    if (this.items.length === 0) {
      this.cancel()
      return
    }

    if (this.selectedIndex >= this.items.length) {
      this.selectedIndex = this.items.length - 1
    } else if (idx < this.selectedIndex) {
      this.selectedIndex = Math.max(0, this.selectedIndex - 1)
    }

    if (this.mode === 'visible') {
      this.emitCurrentState()
    }
  }

  public commit(): void {
    if (this.mode === 'idle') {
      return
    }
    const wasVisible = this.mode === 'visible'
    const target = this.items[this.selectedIndex] ?? null

    this.resetInternal()
    if (wasVisible) {
      this.deps.setSwitcherOverlayVisible(false)
      this.deps.emitState(CLOSED_STATE)
    }

    if (target) {
      this.deps.activateTab(target.id)
    }
  }

  public cancel(): void {
    if (this.mode === 'idle') {
      return
    }
    const wasVisible = this.mode === 'visible'
    this.resetInternal()

    if (wasVisible) {
      this.deps.setSwitcherOverlayVisible(false)
      this.deps.emitState(CLOSED_STATE)
    }
  }

  public destroy(): void {
    this.clearHoldTimer()
    this.mode = 'idle'
    this.items = []
    this.selectedIndex = 0
    this.backdropDataUrl = null
  }

  private openVisualOverlay(): void {
    this.mode = 'visible'
    this.deps.setSwitcherOverlayVisible(true)
    this.deps.focusChrome()
    this.emitCurrentState()
  }

  private emitCurrentState(): void {
    this.deps.emitState({
      isOpen: true,
      items: this.items.map((item) => ({ ...item })),
      selectedIndex: this.selectedIndex,
      columns: computeSwitcherColumns(this.items.length),
      backdropDataUrl: this.backdropDataUrl
    })
  }

  private resetInternal(): void {
    this.clearHoldTimer()
    this.sessionSeq += 1
    this.mode = 'idle'
    this.items = []
    this.selectedIndex = 0
    this.backdropDataUrl = null
  }

  private clearHoldTimer(): void {
    if (this.holdTimer !== null) {
      clearTimeout(this.holdTimer)
      this.holdTimer = null
    }
  }
}
