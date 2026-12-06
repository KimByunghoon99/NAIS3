import { expect, it } from 'vitest'
import type { Scene } from '../src/shared/types'
import { markProjectR2Conflicts, planProjectOutfit } from '../src/shared/project-assets'

it('plans each picked asset, honors an individual mask exception and detects duplicate R2 paths', () => {
  const scene: Scene = {
    id: 3,
    presetId: 1,
    name: '402_scene',
    prompt: '',
    negativePrompt: '',
    width: 832,
    height: 1216,
    reserveCount: 0,
    reserves: {},
    thumbnailPath: '',
    thumbnailUrl: '',
    imageCount: 3,
    hasFavorite: true,
    favoriteCount: 2,
    assetTarget: 1
  }
  const outfit = {
    code: 'N1',
    name: 'Coat',
    scenePresetIds: [1],
    maskRequired: true,
    r2Folder: 'C01/N1',
    maskOverrides: { '1:3': false }
  }
  const first = planProjectOutfit(outfit, new Map([[1, [scene]]]))
  expect(first.scenes[0].files.map(({ name, mask }) => [name, mask])).toEqual([
    ['402.webp', 'optional'],
    ['402_2.webp', 'optional']
  ])
  const second = planProjectOutfit(
    { ...outfit, code: 'N2', scenePresetIds: [2] },
    new Map([[2, [{ ...scene, presetId: 2 }]]])
  )
  markProjectR2Conflicts([first, second])
  expect(second.scenes[0].files[0]).toMatchObject({
    r2Path: 'C01/N1/402.webp',
    mask: 'missing',
    conflict: true
  })
})
