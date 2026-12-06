import type { ImportedScene } from '@shared/scene-transfer'
import {
  nextBrowserId,
  type BrowserImage,
  type BrowserScene,
  type BrowserState
} from './browser-db'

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
    hasFavorite: false,
    ...(scene.assetCode ? { assetCode: scene.assetCode } : {}),
    ...(scene.assetTarget ? { assetTarget: scene.assetTarget } : {})
  }))
  state.scenes = [...state.scenes, ...items]
  return items
}

type GalleryImage = Pick<BrowserImage, 'id' | 'sceneId' | 'favorite' | 'thumbnail' | 'filePath'>

/** Match the desktop scene list: a favorite cover ranks first, then the newest image. */
export function refreshBrowserSceneGalleries(
  scenes: readonly BrowserScene[],
  images: readonly GalleryImage[]
): BrowserScene[] {
  const galleries = new Map<number, { count: number; favoriteCount: number; cover: GalleryImage }>()
  for (const image of images) {
    if (image.sceneId === null) continue
    const current = galleries.get(image.sceneId)
    if (!current) {
      galleries.set(image.sceneId, {
        count: 1,
        favoriteCount: image.favorite ? 1 : 0,
        cover: image
      })
      continue
    }
    current.count++
    if (image.favorite) current.favoriteCount++
    if (image.favorite === current.cover.favorite ? image.id > current.cover.id : image.favorite) {
      current.cover = image
    }
  }
  return scenes.map((scene) => {
    const gallery = galleries.get(scene.id)
    return {
      ...scene,
      imageCount: gallery?.count ?? 0,
      hasFavorite: gallery?.cover.favorite ?? false,
      favoriteCount: gallery?.favoriteCount ?? 0,
      thumbnail: gallery?.cover.thumbnail ?? '',
      thumbnailPath: gallery?.cover.filePath ?? ''
    }
  })
}
