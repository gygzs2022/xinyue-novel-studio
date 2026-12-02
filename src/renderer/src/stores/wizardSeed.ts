// 首页「用这个方向开书」把方向塞进这里，再跳到开书向导。
// 用 store 而不是 URL 参数：方向里字段多，塞进 hash 又长又难维护。
import { create } from 'zustand'

export interface WizardSeed {
  /** 来自首页推荐：平台会被锁死，不让改 */
  fromRecommend: boolean
  platformCode: string
  category: string
  title: string
  genre: string
  synopsis: string
  intro: string
  idea: string
}

interface WizardSeedStore {
  seed: WizardSeed | null
  setSeed: (seed: WizardSeed) => void
  clear: () => void
}

export const useWizardSeed = create<WizardSeedStore>((set) => ({
  seed: null,
  setSeed: (seed) => set({ seed }),
  clear: () => set({ seed: null }),
}))
