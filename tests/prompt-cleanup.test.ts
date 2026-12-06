import { describe, expect, it } from 'vitest'
import { preprocessRequest } from '../src/main/fragments/request'
import type { GenerationRequest } from '../src/shared/types'

const request: GenerationRequest = {
  model: 'nai-diffusion-4-5-full',
  prompt: '',
  negativePrompt: '',
  width: 832,
  height: 1216,
  steps: 28,
  cfgScale: 5,
  cfgRescale: 0,
  sampler: 'k_euler',
  noiseSchedule: 'karras',
  seed: 42,
  variety: false,
  qualityToggle: false,
  ucPreset: 4,
  characterPrompts: [],
  useCoords: false
}

const fragments = {
  getLines: (name: string) => (name === 'framing' ? ['1.2::upper body::'] : null)
}
const rule = { id: 'portrait', enabled: true, whenAll: ['upper body'], remove: ['shoes'] }

describe('generation prompt cleanup', () => {
  it('applies opted-in rules after fragment expansion and keeps split metadata consistent', () => {
    const input: GenerationRequest = {
      ...request,
      prompt: '<framing>, shoes, portrait',
      promptParts: { base: '<framing>', additional: 'shoes', detail: 'portrait, {{smile}}' },
      characterPrompts: [{ prompt: 'upper body, shoes', negativePrompt: '', enabled: true }],
      promptCleanup: { positive: [rule] }
    }

    const prepared = preprocessRequest(input, fragments)
    expect(prepared.prompt).toBe('1.2::upper body::, portrait, {{smile}}')
    expect(prepared.promptParts).toEqual({
      base: '1.2::upper body::',
      additional: '',
      detail: 'portrait, {{smile}}'
    })
    expect(prepared.characterPrompts[0].prompt).toBe('upper body, shoes')
    expect(prepared).not.toHaveProperty('promptCleanup')
    expect(input.promptParts?.additional).toBe('shoes')
  })

  it('isolates positive and negative rules and ignores invalid saved entries', () => {
    const result = preprocessRequest(
      {
        ...request,
        prompt: 'upper body, shoes',
        negativePrompt: 'upper body, shoes',
        promptCleanup: {
          positive: [{ ...rule, enabled: false }],
          negative: [rule, { ...rule, remove: null } as unknown as typeof rule]
        }
      },
      fragments
    )
    expect(result.prompt).toBe('upper body, shoes')
    expect(result.negativePrompt).toBe('upper body')
  })

  it('prepends shared negatives only on supported models and preserves local editor text', () => {
    const input: GenerationRequest = {
      ...request,
      negativePrompt: 'blur, pubic_hair',
      commonNegatives: { enabled: true, avoidYouth: true, avoidPubicHair: true, extra: 'noise' }
    }
    const prepared = preprocessRequest(input, fragments)
    expect(prepared.negativePrompt).toBe(
      'child, loli, shota, school uniform, pubic hair, noise, blur'
    )
    expect(prepared).not.toHaveProperty('commonNegatives')
    expect(input.negativePrompt).toBe('blur, pubic_hair')
    expect(
      preprocessRequest({ ...input, model: 'nai-diffusion-5-full-medium' }, fragments)
        .negativePrompt
    ).toBe('blur, pubic_hair')
  })
})
