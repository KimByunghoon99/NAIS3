// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { isComparisonBatch } from '../src/shared/artist-comparison'
import type { PromptPreset, Scene } from '../src/shared/types'
import { createArtistComparisonRequests } from '../src/renderer/src/stores/artist-comparison'
import { DEFAULT_REQUEST } from '../src/renderer/src/stores/generation-store'

it('keeps seed, framing, scene and characters constant across two profile requests', () => {
  const profile: PromptPreset = {
    id: 1,
    name: 'V4.5',
    prompt: 'style A',
    negativePrompt: 'blur',
    params: { model: 'nai-diffusion-4-5-full', width: 1024, steps: 28, artistProfile: {} },
    promptParts: null
  }
  const variants = [
    profile,
    {
      ...profile,
      id: 2,
      name: 'V5',
      prompt: 'style B',
      params: { ...profile.params, model: 'nai-diffusion-5-full', steps: 22 }
    }
  ]
  const base = {
    ...DEFAULT_REQUEST,
    seed: 89,
    characterPrompts: [{ prompt: 'portrait', negativePrompt: '', enabled: true }]
  }
  const scene: Scene = {
    id: 5,
    presetId: 2,
    name: 'Scene',
    prompt: 'mountains',
    negativePrompt: '',
    width: 832,
    height: 1216,
    reserveCount: 0,
    reserves: {},
    thumbnailUrl: '',
    thumbnailPath: '',
    imageCount: 0,
    hasFavorite: false
  }

  const requests = createArtistComparisonRequests(variants, base, 42, scene)
  expect(isComparisonBatch(requests)).toBe(true)
  expect(
    requests.map(({ seed, width, height, sceneId, characterPrompts }) => ({
      seed,
      width,
      height,
      sceneId,
      characterPrompts
    }))
  ).toEqual(
    Array(2).fill({
      seed: 42,
      width: 832,
      height: 1216,
      sceneId: 5,
      characterPrompts: base.characterPrompts
    })
  )
  expect(requests.map(({ model, steps, prompt }) => ({ model, steps, prompt }))).toEqual([
    { model: 'nai-diffusion-4-5-full', steps: 28, prompt: 'style A, mountains' },
    { model: 'nai-diffusion-5-full', steps: 22, prompt: 'style B, mountains' }
  ])
  expect(base.seed).toBe(89)
  expect(isComparisonBatch([requests[0], { ...requests[1], seed: 43 }])).toBe(false)
  expect(() => createArtistComparisonRequests([profile, profile], base, 42)).toThrow()
})
