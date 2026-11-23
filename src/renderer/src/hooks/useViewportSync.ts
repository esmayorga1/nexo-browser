import { useEffect, useRef, type RefObject } from 'react'
import type { ViewportBounds } from '@shared/types'

export function useViewportSync(
  ref: RefObject<HTMLDivElement | null>,
  isSidebarOpen: boolean,
  sidebarWidth: number
): void {
  const lastBoundsRef = useRef<ViewportBounds | null>(null)

  useEffect(() => {
    const element = ref.current
    const api = window.nexoAPI
    if (!element || !api) return

    const syncBounds = (): void => {
      const rect = element.getBoundingClientRect()
      const nextBounds: ViewportBounds = {
        x: Math.max(0, Math.round(rect.left)),
        y: Math.max(0, Math.round(rect.top)),
        width: Math.max(0, Math.round(rect.width)),
        height: Math.max(0, Math.round(rect.height))
      }

      const prev = lastBoundsRef.current
      if (
        prev &&
        prev.x === nextBounds.x &&
        prev.y === nextBounds.y &&
        prev.width === nextBounds.width &&
        prev.height === nextBounds.height
      ) {
        return
      }

      lastBoundsRef.current = nextBounds
      void api.setViewportBounds(nextBounds)
    }

    const frameId = window.requestAnimationFrame(syncBounds)
    const resizeObserver = new ResizeObserver(() => {
      syncBounds()
    })
    resizeObserver.observe(element)
    window.addEventListener('resize', syncBounds)

    return () => {
      window.cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      window.removeEventListener('resize', syncBounds)
    }
  }, [ref, isSidebarOpen, sidebarWidth])
}
