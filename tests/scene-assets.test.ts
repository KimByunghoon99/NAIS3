import { expect, it } from 'vitest'
import {
  normalizeAssetCode,
  readAssetTarget,
  sceneAssetFileNames,
  sceneNameAssetCode
} from '../src/shared/scene-assets'
import { isSceneIncomplete } from '../src/shared/scene-progress'
import { parseSceneImport, serializeScenes } from '../src/shared/scene-transfer'

it('keeps leading zeroes and alphanumeric suffixes in portable asset records', () => {
  const scene = {
    name: '012_풍경',
    prompt: 'mountains',
    negativePrompt: '',
    width: 832,
    height: 1216,
    assetCode: '01A',
    assetTarget: 2
  }
  expect(parseSceneImport(serializeScenes([scene]))).toEqual([scene])
  expect(sceneNameAssetCode('54_1_단풍')).toBe('54_1')
  expect(normalizeAssetCode('012')).toBe('012')
  expect(normalizeAssetCode('../012')).toBeNull()
  expect(normalizeAssetCode('1:2')).toBeNull()
  expect(readAssetTarget(0)).toBeUndefined()
})

it('only completes an asset when the picked image count meets its target', () => {
  const base = { imageCount: 6, hasFavorite: true, favoriteCount: 2 }
  expect(isSceneIncomplete({ ...base, assetTarget: 3 }, 'belowTarget')).toBe(true)
  expect(isSceneIncomplete({ ...base, assetTarget: 2 }, 'belowTarget')).toBe(false)
})

it('names the primary asset by its exact number and suffixes additional picks', () => {
  expect(sceneAssetFileNames('01A', 3)).toEqual(['01A.webp', '01A_2.webp', '01A_3.webp'])
  expect(sceneAssetFileNames('54_1', 1)).toEqual(['54_1.webp'])
  expect(sceneAssetFileNames('../54_1', 1)).toBeNull()
})
