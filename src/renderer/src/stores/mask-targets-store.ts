import { create } from 'zustand'
import { useLayoutStore } from './layout-store'

export type BatchMaskTarget = {
  id: number
  name: string
  filePath: string
  assetCode?: string | null
  thumbnailUrl?: string
}

export const useMaskTargetsStore = create<{ targets: BatchMaskTarget[]; outfit?: string }>(() => ({ targets: [] }))

export function openMaskTargets(targets: BatchMaskTarget[], outfit?: string): void {
  if (!targets.length) return
  useMaskTargetsStore.setState({ targets, outfit })
  const layout = useLayoutStore.getState()
  if (layout.hiddenPages.includes('mask')) layout.setPageHidden('mask', false)
  layout.setCenterMode('mask')
}
