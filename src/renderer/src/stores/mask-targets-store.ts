import { create } from 'zustand'
import { useLayoutStore } from './layout-store'

export type BatchMaskTarget = {
  id: number
  name: string
  filePath: string
  assetCode?: string | null
  thumbnailUrl?: string
}

export const useMaskTargetsStore = create<{ targets: BatchMaskTarget[] }>(() => ({ targets: [] }))

export function openMaskTargets(targets: BatchMaskTarget[]): void {
  if (!targets.length) return
  useMaskTargetsStore.setState({ targets })
  const layout = useLayoutStore.getState()
  if (layout.hiddenPages.includes('mask')) layout.setPageHidden('mask', false)
  layout.setCenterMode('mask')
}
