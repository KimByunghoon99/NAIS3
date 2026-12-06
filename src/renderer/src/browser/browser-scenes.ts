import type { ImportedScene } from '@shared/scene-transfer'
import { nextBrowserId, type BrowserScene, type BrowserState } from './browser-db'

export function appendBrowserScenes(
  state: BrowserState,
  presetId: number,
  scenes: readonly ImportedScene[],
  defaults: { name: string; width: number; height: number }
): BrowserScene[] {
  const items = scenes.map((scene) => ({
    id: nextBrowserId(state),
    presetId,
    name: scene.name ?? defaults.name,
    prompt: scene.prompt,
    negativePrompt: scene.negativePrompt ?? '',
    width: scene.width ?? defaults.width,
    height: scene.height ?? defaults.height,
    reserveCount: 0,
    reserves: {},
    thumbnail: '',
    thumbnailPath: '',
    imageCount: 0,
    hasFavorite: false
  }))
  state.scenes = [...state.scenes, ...items]
  return items
}
