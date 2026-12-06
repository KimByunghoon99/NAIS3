import { expect, it } from 'vitest'
import { isSceneIncomplete, summarizeSceneProgress } from '../src/shared/scene-progress'
import {
  appendBrowserScenes,
  refreshBrowserSceneGalleries
} from '../src/renderer/src/browser/browser-scenes'
import { emptyState } from '../src/renderer/src/browser/browser-db'

it('reports missing generation separately from missing review selections', () => {
  const scenes = [
    { imageCount: 0, hasFavorite: false },
    { imageCount: 3, hasFavorite: false },
    { imageCount: 2, hasFavorite: true }
  ]
  expect(summarizeSceneProgress(scenes)).toEqual({
    total: 3,
    generated: 2,
    selected: 1,
    images: 5,
    complete: 1
  })
  expect(scenes.filter((scene) => isSceneIncomplete(scene, 'missingImages'))).toEqual([scenes[0]])
  expect(scenes.filter((scene) => isSceneIncomplete(scene, 'missingFavorite'))).toEqual(
    scenes.slice(0, 2)
  )
})

it('uses current browser images for counts and favorites, including after deletion', () => {
  const state = emptyState()
  const [scene] = appendBrowserScenes(state, 1, [{ prompt: '' }], {
    name: 'Scene',
    width: 832,
    height: 1216
  })
  const older = {
    id: 2,
    sceneId: scene.id,
    favorite: true,
    thumbnail: 'cover',
    filePath: 'cover.png'
  }
  const latest = {
    id: 3,
    sceneId: scene.id,
    favorite: false,
    thumbnail: 'latest',
    filePath: 'latest.png'
  }
  expect(refreshBrowserSceneGalleries([scene], [latest, older])[0]).toMatchObject({
    imageCount: 2,
    hasFavorite: true,
    thumbnailPath: 'cover.png'
  })
  expect(refreshBrowserSceneGalleries([scene], [latest])[0]).toMatchObject({
    imageCount: 1,
    hasFavorite: false,
    thumbnailPath: 'latest.png'
  })
  expect(refreshBrowserSceneGalleries([scene], [])[0]).toMatchObject({
    imageCount: 0,
    hasFavorite: false,
    thumbnailPath: ''
  })
})
