// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import type { NaisApi } from '../src/preload/index'
import type { PromptPreset } from '../src/shared/types'
import {
  applyPromptPreset,
  usePromptPresetsStore
} from '../src/renderer/src/stores/prompt-presets-store'
import { DEFAULT_REQUEST, useGenerationStore } from '../src/renderer/src/stores/generation-store'

afterEach(() => vi.useRealTimers())

it('loads model settings and supported references without changing active characters or the seed', () => {
  vi.useFakeTimers()
  window.nais = { invoke: vi.fn().mockResolvedValue(undefined) } as unknown as NaisApi
  const characters = [{ prompt: 'portrait', negativePrompt: '', enabled: true }]
  useGenerationStore.setState({
    request: { ...DEFAULT_REQUEST, characterPrompts: characters, seed: 52 }
  })
  const style: PromptPreset = {
    id: 7,
    name: 'V5 style',
    prompt: '1.2::artist:sample::',
    negativePrompt: 'blur',
    params: {
      model: 'nai-diffusion-5-full',
      width: 1024,
      artistProfile: { references: { vibeIds: [5], charRefIds: [8] } }
    },
    promptParts: null
  }
  usePromptPresetsStore.setState({
    presets: [style, { ...style, id: 8, params: null }]
  })
  expect(applyPromptPreset(7)).toBe(true)
  expect(useGenerationStore.getState().request).toMatchObject({
    model: 'nai-diffusion-5-full',
    prompt: '1.2::artist:sample::',
    negativePrompt: 'blur',
    width: 1024,
    charRefIds: [8],
    characterPrompts: characters,
    seed: 52
  })
  expect(useGenerationStore.getState().request.vibeIds).toBeUndefined()
  expect(useGenerationStore.getState().request).not.toHaveProperty('artistProfile')
  expect(applyPromptPreset(8)).toBe(true)
  expect(useGenerationStore.getState().request.charRefIds).toBeUndefined()
  vi.runOnlyPendingTimers()
})
