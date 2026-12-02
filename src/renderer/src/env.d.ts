import type { XinyueApi } from '../../preload'

declare global {
  interface Window {
    xinyue?: XinyueApi
  }
}

export {}
