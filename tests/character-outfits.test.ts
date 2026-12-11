import { describe, expect, it } from 'vitest'
import {
  automaticScene,
  composeOutfit,
  convertOutfitProfile,
  inferFraming,
  parseOutfitBundle
} from '../src/shared/character-outfits'
import { applySceneRequest, planSceneReservations } from '../src/shared/scene-request'
import type { CharacterPromptInput, GenerationRequest, Scene } from '../src/shared/types'

const character: CharacterPromptInput = {
  prompt: 'silver hair, 1.30::blue blouse::, {black skirt}, boots, 2::a, b::',
  negativePrompt: '[sandals], low quality',
  center: { x: 0.3, y: 0.6 },
  enabled: true
}
const scene = (id: number, prompt: string): Scene =>
  ({
    id,
    prompt,
    reserves: { cast: 1, second: 1 },
    width: 832,
    height: 1216,
    negativePrompt: 'crowd'
  }) as Scene

describe('character outfit synthesis', () => {
  it('converts known whole tags and keeps compound weights and the source intact', () => {
    const profile = convertOutfitProfile(character)
    expect(profile.fixed).toEqual({ positive: 'silver hair, 2::a, b::', negative: 'low quality' })
    expect(profile.presets[0].slots.top.positive).toBe('1.30::blue blouse::')
    expect(profile.presets[0].slots.bottom.positive).toBe('{black skirt}')
    expect(profile.presets[0].slots.shoes).toEqual({ positive: 'boots', negative: '[sandals]' })
    expect(character.prompt).toContain('1.30::blue blouse::')
    const opaque = { prompt: 'hair, <fragment>, coat', negativePrompt: '' }
    expect(convertOutfitProfile(opaque).fixed.positive).toBe(opaque.prompt)
  })

  it('filters slots by framing, lets manual overrides win, and shares conditional cleanup', () => {
    const profile = convertOutfitProfile(character)
    profile.sceneOverrides[1] = {
      slots: {
        top: { action: 'exclude' },
        shoes: { action: 'keep' },
        bottom: { action: 'replace', tags: { positive: '-0.5::trousers::', negative: '[jeans]' } }
      }
    }
    profile.rules.positive.push({
      id: 'clean',
      enabled: true,
      whenAll: ['upper body'],
      remove: ['boots']
    })
    profile.rules.negative.push({
      id: 'clean-uc',
      enabled: true,
      whenAll: ['upper body'],
      remove: ['sandals']
    })
    const result = composeOutfit(profile, automaticScene, 1, '1.2::upper_body::')
    expect(inferFraming('{cowboy shot}')).toBe('thighs')
    expect(result.framing).toBe('upper')
    expect(result.positive.prompt).toBe('silver hair, 2::a, b::, -0.5::trousers::')
    expect(result.positive.removed).toEqual(['boots'])
    expect(result.negative.prompt).toBe('low quality, [jeans]')
    expect(result.negative.removed).toEqual(['[sandals]'])
    expect(result.rows.map(({ state }) => state)).toContain('autoExcluded')
    expect(result.rows.find(({ slot }) => slot.id === 'shoes')?.state).toBe('keep')
  })

  it('resolves a common situation per character in immediate and cast-major reserved requests', () => {
    const profile = convertOutfitProfile(character)
    const second = { ...character, prompt: 'red hair, green coat', negativePrompt: '' }
    const secondProfile = convertOutfitProfile(second)
    profile.presets.find(({ id }) => id === 'sports')!.slots.top = {
      positive: 'sports bra',
      negative: 'blouse'
    }
    secondProfile.presets.find(({ id }) => id === 'sports')!.slots.top = {
      positive: 'red tank top',
      negative: ''
    }
    const scenes = [scene(1, 'upper body'), scene(2, 'close-up')]
    const request = {
      prompt: 'rating',
      negativePrompt: 'blur',
      seed: 12,
      characterPrompts: [character, second],
      outfitRequest: {
        profiles: [profile, secondProfile],
        scenes: { 1: { framing: 'auto', situation: 'sports' } }
      }
    } as GenerationRequest
    const snapshot = JSON.stringify(request)
    const result = planSceneReservations(
      scenes,
      [
        { castId: 'cast', request },
        {
          castId: 'second',
          request: {
            ...request,
            characterPrompts: [second],
            outfitRequest: {
              ...request.outfitRequest!,
              profiles: [secondProfile]
            }
          }
        }
      ],
      true,
      () => 0
    )
    expect(
      result.requests.map((item) => item.characterPrompts.map(({ prompt }) => prompt))
    ).toEqual([
      ['silver hair, 2::a, b::, sports bra', 'red hair, red tank top'],
      ['silver hair, 2::a, b::', 'red hair'],
      ['red hair, red tank top'],
      ['red hair']
    ])
    expect(result.requests[0]).toEqual({ ...applySceneRequest(request, scenes[0]), seed: 12 })
    expect(result.requests[0].characterPrompts[0].negativePrompt).toBe('low quality, blouse')
    expect(result.requests[0].characterPrompts[0].center).toEqual(character.center)
    expect(result.requests[0]).not.toHaveProperty('outfitRequest')
    expect(JSON.stringify(request)).toBe(snapshot)
    const { outfitRequest: _outfit, ...legacy } = request
    expect(applySceneRequest(legacy, scenes[0]).characterPrompts).toBe(legacy.characterPrompts)
  })

  it.each([
    ['allNude', []],
    ['nude', ['accessory', 'customAccessory']],
    ['upper', ['top', 'belt', 'hosiery', 'accessory', 'customAccessory']],
    ['aboveKnee', ['top', 'bottom', 'belt', 'hosiery', 'accessory', 'customAccessory']]
  ] as const)(
    'applies %s as a shared scene rule independent of framing and manual keep',
    (outfitMode, expected) => {
      const profile = convertOutfitProfile(character)
      profile.slots.push({
        id: 'customAccessory',
        name: 'Watch',
        category: 'accessory',
        visibleFrom: 'full'
      })
      const ids = ['top', 'bottom', 'belt', 'hosiery', 'shoes', 'accessory', 'customAccessory']
      profile.presets[0].slots = Object.fromEntries(
        ids.map((id) => [id, { positive: id, negative: id + ' uc' }])
      )
      profile.sceneOverrides[1] = { slots: { shoes: { action: 'keep' } } }
      const view = composeOutfit(profile, { ...automaticScene, outfitMode }, 1, 'close-up')
      expect(
        view.rows.filter((row) => row.included && row.tags.positive).map((row) => row.slot.id)
      ).toEqual(expected)
      expect(view.rows.find((row) => row.slot.id === 'shoes')?.state).toBe('sceneExcluded')
      expect(view.positive.prompt).not.toContain('shoes')
      expect(view.negative.prompt).not.toContain('shoes uc')
    }
  )

  it('uses a shared exclusion for an unconverted character while leaving its source untouched', () => {
    const request = {
      prompt: '',
      negativePrompt: '',
      characterPrompts: [character],
      outfitRequest: {
        profiles: [null],
        scenes: { 1: { ...automaticScene, outfitMode: 'allNude' } }
      }
    } as GenerationRequest
    const result = applySceneRequest(request, scene(1, 'full body'))
    expect(result.characterPrompts[0].prompt).toBe('silver hair, 2::a, b::')
    expect(character.prompt).toContain('boots')
  })

  it('adds the configured guest only to chosen scenes in immediate and reserved generation', () => {
    const guest = { ...character, prompt: 'guest, black boots', enabled: true }
    const request = {
      prompt: '',
      negativePrompt: '',
      characterPrompts: [character],
      seed: 10,
      outfitRequest: {
        profiles: [null],
        scenes: { 1: { ...automaticScene, extraCharacterId: 7, outfitMode: 'aboveKnee' } },
        extraCharacters: { 7: { character: guest, profile: null } }
      }
    } as GenerationRequest
    const first = scene(1, 'full body')
    const second = scene(2, 'full body')
    const immediate = applySceneRequest(request, first)
    expect(immediate.characterPrompts.map(({ prompt }) => prompt)).toEqual([
      'silver hair, 2::a, b::, 1.30::blue blouse::, {black skirt}',
      'guest'
    ])
    expect(applySceneRequest(request, second).characterPrompts).toEqual([character])
    const plan = planSceneReservations(
      [first, second],
      [{ castId: 'cast', request }],
      true,
      () => 0
    )
    expect(plan.requests.map(({ characterPrompts }) => characterPrompts.length)).toEqual([2, 1])
    expect(guest.prompt).toBe('guest, black boots')
    expect(immediate.outfitRequest).toBeUndefined()
  })

  it('replaces shared locations in normal and split prompts only for the chosen scene', () => {
    const first = scene(1, 'on bed, standing, bathroom')
    const other = scene(2, 'smile')
    const request = {
      prompt: '1.2::bedroom::, soft lighting, on_bed, ivy room',
      negativePrompt: 'blur',
      characterPrompts: [character],
      seed: 5,
      outfitRequest: {
        profiles: [null],
        scenes: {
          1: { ...automaticScene, location: { prompt: '[bathroom]', remove: ['ivy room'] } }
        }
      }
    } as GenerationRequest
    expect(applySceneRequest(request, first).prompt).toBe('soft lighting, standing, [bathroom]')
    expect(applySceneRequest(request, other).prompt).toBe(
      '1.2::bedroom::, soft lighting, on_bed, ivy room, smile'
    )
    expect(
      applySceneRequest({ ...request, prompt: '<style>, bedroom, <props>, on bed' }, first).prompt
    ).toBe('<style>, <props>, standing, [bathroom]')
    const split = {
      ...request,
      promptParts: {
        base: '1.2::bedroom::, 1.5::artist::',
        additional: 'on bed, warm lighting',
        detail: 'ivy room, happy'
      }
    }
    const generated = applySceneRequest(split, first)
    expect(generated.prompt).toBe('1.5::artist::, warm lighting, happy, standing, [bathroom]')
    expect(generated.promptParts?.detail).toBe('happy, standing, [bathroom]')
    expect(generated.negativePrompt).toBe('blur, crowd')
    const batch = planSceneReservations(
      [first, other],
      [{ castId: 'cast', request }],
      true,
      () => 5
    )
    expect(batch.requests.map(({ prompt }) => prompt)).toEqual([
      'soft lighting, standing, [bathroom]',
      '1.2::bedroom::, soft lighting, on_bed, ivy room, smile'
    ])
  })

  it('shares the same weighted outfit between all actors while retaining fixed prompts and framing', () => {
    const second = { ...character, prompt: 'green eyes, red coat', negativePrompt: '' }
    const profile = convertOutfitProfile(character)
    profile.sceneOverrides[3] = {
      slots: { top: { action: 'replace', tags: { positive: 'purple jacket', negative: '' } } }
    }
    profile.rules.positive.push({
      id: 'rule',
      enabled: true,
      whenAll: ['track jacket'],
      remove: ['track jacket']
    })
    const selected = {
      id: 'gym',
      name: '체육복',
      slots: {
        top: { positive: '1.25::track jacket::', negative: '[blazer]' },
        bottom: { positive: 'gym shorts', negative: '' }
      }
    }
    const request = {
      prompt: '',
      negativePrompt: '',
      characterPrompts: [character, second],
      seed: 8,
      outfitRequest: {
        profiles: [profile, null],
        scenes: { 3: { ...automaticScene, sharedOutfitId: selected.id, outfitMode: 'upper' } },
        sharedOutfits: [selected]
      }
    } as GenerationRequest
    expect(
      applySceneRequest(request, scene(3, 'full body')).characterPrompts.map(({ prompt }) => prompt)
    ).toEqual(['silver hair, 2::a, b::, 1.25::track jacket::', 'green eyes, 1.25::track jacket::'])
    expect(
      planSceneReservations(
        [scene(3, 'full body')],
        [{ castId: 'cast', request }],
        true,
        () => 0
      ).requests[0].characterPrompts.map(({ negativePrompt }) => negativePrompt)
    ).toEqual(['low quality, [blazer]', '[blazer]'])
    expect(applySceneRequest(request, scene(4, 'full body')).characterPrompts[1].prompt).toBe(
      second.prompt
    )
    const bundle = {
      version: 1,
      characters: {},
      scenes: request.outfitRequest!.scenes,
      sharedOutfits: [selected]
    }
    expect(parseOutfitBundle(bundle)).toEqual(bundle)
    expect(() => parseOutfitBundle({ ...bundle, sharedOutfits: [] })).toThrow()
  })

  it('round-trips settings and rejects invalid slot and preset references', () => {
    const profile = convertOutfitProfile(character)
    const bundle = { version: 1, characters: { 1: profile }, scenes: { 2: automaticScene } }
    expect(parseOutfitBundle(JSON.parse(JSON.stringify(bundle)))).toEqual(bundle)
    expect(() => parseOutfitBundle({ ...bundle, version: 2 })).toThrow()
    expect(() =>
      parseOutfitBundle({
        ...bundle,
        characters: { 1: { ...profile, defaultPresetId: 'missing' } }
      })
    ).toThrow()
    expect(() =>
      parseOutfitBundle({
        ...bundle,
        characters: {
          1: { ...profile, sceneOverrides: { 2: { slots: { missing: { action: 'keep' } } } } }
        }
      })
    ).toThrow()
  })
})
