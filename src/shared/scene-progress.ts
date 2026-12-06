import { DEFAULT_ASSET_TARGET } from './scene-assets'
import type { Scene } from './types'

type SceneProgress = Pick<Scene, 'imageCount' | 'hasFavorite' | 'favoriteCount' | 'assetTarget'>

export type SceneProgressFilter = 'missingImages' | 'missingFavorite' | 'belowTarget'

export function summarizeSceneProgress(scenes: readonly SceneProgress[]): {
  total: number
  generated: number
  selected: number
  images: number
  complete: number
} {
  let generated = 0
  let selected = 0
  let images = 0
  let complete = 0
  for (const scene of scenes) {
    if (scene.imageCount > 0) generated++
    if (scene.hasFavorite) selected++
    images += scene.imageCount
    if (!isSceneIncomplete(scene, 'belowTarget')) complete++
  }
  return { total: scenes.length, generated, selected, images, complete }
}

export function isSceneIncomplete(scene: SceneProgress, filter: SceneProgressFilter): boolean {
  if (filter === 'missingImages') return scene.imageCount === 0
  if (filter === 'missingFavorite') return !scene.hasFavorite
  return (
    (scene.favoriteCount ?? (scene.hasFavorite ? 1 : 0)) <
    (scene.assetTarget ?? DEFAULT_ASSET_TARGET)
  )
}
