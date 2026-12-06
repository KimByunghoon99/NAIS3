import type { Scene } from './types'

type SceneProgress = Pick<Scene, 'imageCount' | 'hasFavorite'>

export type SceneProgressFilter = 'missingImages' | 'missingFavorite'

export function summarizeSceneProgress(scenes: readonly SceneProgress[]): {
  total: number
  generated: number
  selected: number
  images: number
} {
  let generated = 0
  let selected = 0
  let images = 0
  for (const scene of scenes) {
    if (scene.imageCount > 0) generated++
    if (scene.hasFavorite) selected++
    images += scene.imageCount
  }
  return { total: scenes.length, generated, selected, images }
}

export function isSceneIncomplete(scene: SceneProgress, filter: SceneProgressFilter): boolean {
  return filter === 'missingImages' ? scene.imageCount === 0 : !scene.hasFavorite
}
