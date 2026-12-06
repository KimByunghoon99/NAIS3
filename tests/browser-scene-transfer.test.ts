import { expect, it } from 'vitest'
import { parseSceneImport, serializeScenes } from '../src/shared/scene-transfer'
import { emptyState } from '../src/renderer/src/browser/browser-db'
import { appendBrowserScenes } from '../src/renderer/src/browser/browser-scenes'

it('appends an AIChatDev scene bundle to a browser preset with fresh IDs and zero reservations', () => {
  const state = emptyState()
  const defaults = { name: 'Scene', width: 832, height: 1216 }
  appendBrowserScenes(state, 1, [{ name: 'Existing', prompt: 'forest' }], defaults)
  const raw = JSON.stringify({
    version: 1,
    scenes: [
      {
        name: '010_풍경',
        prompt: '1.2::mountains::',
        negativePrompt: 'lowres',
        width: 1216,
        height: 832
      }
    ]
  })
  const scenes = parseSceneImport(raw)
  expect(scenes).not.toBeNull()
  const [newScene] = appendBrowserScenes(state, 2, scenes!, defaults)
  expect(state.scenes).toHaveLength(2)
  expect(newScene).toMatchObject({
    id: 2,
    presetId: 2,
    name: '010_풍경',
    reserveCount: 0,
    imageCount: 0
  })
  expect(serializeScenes(state.scenes.filter((scene) => scene.presetId === 2))).toEqual(
    serializeScenes([
      {
        name: '010_풍경',
        prompt: '1.2::mountains::',
        negativePrompt: 'lowres',
        width: 1216,
        height: 832
      }
    ])
  )
})
