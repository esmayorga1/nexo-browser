import type { NexoBridgeAPI } from '@shared/types'

declare global {
  interface Window {
    readonly nexoAPI: NexoBridgeAPI
  }
}

export {}
