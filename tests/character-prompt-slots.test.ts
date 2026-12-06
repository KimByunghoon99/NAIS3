import { expect, it } from 'vitest'
import {
  mergeCharacterPromptSlots,
  readCharacterPromptSlots,
  resolveCharacterPromptPatch
} from '../src/shared/character-prompt-slots'
import { removeComments } from '../src/shared/nai-presets'

const slots = {
  appearance: '1.2::portrait::',
  hair: 'blue hair',
  outfit: 'coat',
  expression: '',
  pose: 'looking at viewer'
}

it('keeps the established single prompt output and resets stale slots after a flat edit', () => {
  expect(resolveCharacterPromptPatch({ promptSlots: slots })).toEqual({
    promptSlots: slots,
    prompt: '1.2::portrait::, blue hair, coat, looking at viewer'
  })
  expect(resolveCharacterPromptPatch({ promptSlots: null })).toEqual({ promptSlots: null })
  expect(resolveCharacterPromptPatch({ prompt: 'edited' })).toEqual({
    prompt: 'edited',
    promptSlots: null
  })
  expect(readCharacterPromptSlots({ appearance: 'invalid data' })).toBeNull()
})

it('keeps comment lines separate when merging editor fields', () => {
  const prompt = mergeCharacterPromptSlots({
    ...slots,
    appearance: 'portrait\n# local note',
    hair: '# another note\nblue hair'
  })
  expect(removeComments(prompt)).not.toContain('#')
  expect(removeComments(prompt)).toContain('blue hair')
})
