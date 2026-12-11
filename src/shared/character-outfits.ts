import {
  applyPromptRules,
  inspectPromptTags,
  parseTags,
  type PromptRule
} from './custom/prompt-rules'
import type { CharacterPromptInput } from './types'

export const OUTFITS_SETTING = 'scene_character_outfits_v1'
export const FRAMINGS = ['face', 'upper', 'thighs', 'full'] as const
export const SCENE_OUTFIT_MODES = ['auto', 'allNude', 'nude', 'upper', 'aboveKnee'] as const
export const OUTFIT_CATEGORIES = ['clothing', 'bottom', 'shoes', 'accessory'] as const
export type SceneOutfitMode = (typeof SCENE_OUTFIT_MODES)[number]
export type OutfitCategory = (typeof OUTFIT_CATEGORIES)[number]

export const SITUATIONS = ['default', 'sports', 'swim', 'sleep'] as const
export const SLOT_DEFAULTS = [
  ['top', 'upper'],
  ['outer', 'upper'],
  ['bottom', 'thighs'],
  ['belt', 'thighs'],
  ['hosiery', 'full'],
  ['shoes', 'full'],
  ['accessory', 'face'],
  ['onepiece', 'upper']
] as const
export type Framing = (typeof FRAMINGS)[number]
export type Situation = (typeof SITUATIONS)[number]
export interface OutfitSlot {
  id: string
  name: string
  visibleFrom: Framing
  category?: OutfitCategory
}
export interface OutfitTags {
  positive: string
  negative: string
}
export interface OutfitPreset {
  id: string
  name: string
  slots: Record<string, OutfitTags>
}
export type SlotOverride = { action: 'keep' | 'exclude' } | { action: 'replace'; tags: OutfitTags }
export interface OutfitSceneOverride {
  presetId?: string
  slots: Record<string, SlotOverride>
}
export interface OutfitProfile {
  fixed: OutfitTags
  slots: OutfitSlot[]
  presets: OutfitPreset[]
  defaultPresetId: string
  sceneOverrides: Record<string, OutfitSceneOverride>
  rules: { positive: PromptRule[]; negative: PromptRule[] }
}
export const COMMON_LOCATION_TAGS = [
  'bedroom',
  'on bed',
  'in bed',
  'bathroom',
  'shower room',
  'in shower',
  'bathtub',
  'in bathtub',
  'living room',
  'kitchen',
  'on couch',
  'on sofa',
  'hallway',
  'dining room',
  'hotel room',
  'office',
  'classroom',
  'locker room',
  'gym',
  'beach',
  'poolside',
  'swimming pool',
  'street',
  'park',
  'forest',
  'garden',
  'indoors',
  'outdoors'
] as const

export interface SceneLocation {
  prompt: string
  remove: string[]
}

export interface OutfitScene {
  framing: 'auto' | Framing
  situation: Situation
  outfitMode?: SceneOutfitMode
  extraCharacterId?: number
  location?: SceneLocation
  sharedOutfitId?: string
}
export interface OutfitBundle {
  version: 1
  characters: Record<string, OutfitProfile>
  scenes: Record<string, OutfitScene>
  sharedOutfits?: OutfitPreset[]
}
export interface OutfitRequest {
  profiles: (OutfitProfile | null)[]
  extraCharacters?: Record<
    number,
    { character: CharacterPromptInput; profile: OutfitProfile | null }
  >
  scenes: OutfitBundle['scenes']
  sharedOutfits?: OutfitPreset[]
}

export const emptyOutfits = (): OutfitBundle => ({ version: 1, characters: {}, scenes: {} })
export const automaticScene: OutfitScene = { framing: 'auto', situation: 'default' }
export const emptyOutfitTags: OutfitTags = { positive: '', negative: '' }

const cue: Record<Framing, readonly string[]> = {
  face: ['face', 'close-up', 'close up', 'portrait', 'head shot', 'headshot', 'face focus'],
  upper: ['upper body', 'bust shot', 'waist up', 'cowboy shot from waist'],
  thighs: ['cowboy shot', 'thigh up', 'thighs up', 'from thighs up', 'knee up'],
  full: ['full body', 'wide shot', 'feet focus']
}
export function inferFraming(prompt: string): Framing {
  const tags = new Set(parseTags(prompt)?.map(({ key }) => key))
  return FRAMINGS.find((frame) => cue[frame].some((key) => tags.has(key))) ?? 'full'
}

const patterns: Record<string, RegExp> = {
  top: /^(?:[a-z0-9 -]+ )?(?:shirt|t-shirt|blouse|tank top|crop top|sweater|sports bra)$/,
  outer: /^(?:[a-z0-9 -]+ )?(?:jacket|coat|cardigan|hoodie|blazer)$/,
  bottom: /^(?:[a-z0-9 -]+ )?(?:pants|trousers|jeans|shorts|skirt|leggings)$/,
  belt: /^(?:[a-z0-9 -]+ )?belt$/,
  hosiery: /^(?:[a-z0-9 -]+ )?(?:socks|stockings|pantyhose|thighhighs|tights)$/,
  shoes: /^(?:[a-z0-9 -]+ )?(?:shoes|boots|sneakers|sandals|heels|loafers)$/,
  accessory: /^(?:[a-z0-9 -]+ )?(?:earrings|necklace|bracelet|glasses|choker|ring)$/,
  onepiece: /^(?:[a-z0-9 -]+ )?(?:dress|swimsuit|bodysuit|leotard|jumpsuit|pajamas)$/
}

export function convertOutfitProfile(
  character: Pick<CharacterPromptInput, 'prompt' | 'negativePrompt'>
): OutfitProfile {
  const defaults: OutfitPreset = { id: 'default', name: '', slots: {} }
  function moveTags(prompt: string, field: keyof OutfitTags): string {
    const chunks = parseTags(prompt)
    if (!chunks) return prompt
    const remaining: string[] = []
    for (const { text, key } of chunks) {
      const id = key && SLOT_DEFAULTS.find(([id]) => patterns[id].test(key))?.[0]
      if (!id) remaining.push(text)
      else {
        const tags = defaults.slots[id] ?? { ...emptyOutfitTags }
        tags[field] = join(tags[field], text)
        defaults.slots[id] = tags
      }
    }
    return remaining.length === chunks.length ? prompt : remaining.join(', ')
  }
  return {
    fixed: {
      positive: moveTags(character.prompt, 'positive'),
      negative: moveTags(character.negativePrompt, 'negative')
    },
    slots: SLOT_DEFAULTS.map(([id, visibleFrom]) => ({ id, name: '', visibleFrom })),
    presets: [defaults, ...SITUATIONS.slice(1).map((id) => ({ id, name: '', slots: {} }))],
    defaultPresetId: 'default',
    sceneOverrides: {},
    rules: { positive: [], negative: [] }
  }
}

function join(...parts: string[]): string {
  return parts
    .filter((part) => part.trim())
    .reduce((left, right) => {
      if (!left) return right
      const comment = /(^|\n)\s*#[^\r\n]*$/.test(left)
      const startsComment = right.trimStart().startsWith('#')
      const base = comment ? left + '\n' : left.trimEnd().replace(/,$/, '')
      const addition = startsComment ? '\n' + right : ' ' + right.trimStart().replace(/^,\s*/, '')
      return base + ',' + addition
    }, '')
}

export function outfitCategory(slot: OutfitSlot): OutfitCategory {
  return (
    slot.category ??
    (slot.id === 'bottom' || slot.id === 'shoes' || slot.id === 'accessory' ? slot.id : 'clothing')
  )
}

function excludedByScene(mode: SceneOutfitMode, category: OutfitCategory): boolean {
  switch (mode) {
    case 'allNude':
      return true
    case 'nude':
      return category !== 'accessory'
    case 'upper':
      return category === 'bottom' || category === 'shoes'
    case 'aboveKnee':
      return category === 'shoes'
    case 'auto':
      return false
  }
}

export function composeOutfit(
  profile: OutfitProfile,
  scene: OutfitScene,
  sceneId: number,
  scenePrompt: string,
  sharedOutfit?: OutfitPreset
) {
  const framing = scene.framing === 'auto' ? inferFraming(scenePrompt) : scene.framing
  const override = sharedOutfit ? undefined : profile.sceneOverrides[sceneId]
  const chosen = profile.presets.find(
    (preset) => preset.id === (override?.presetId ?? scene.situation)
  )
  const fallback = profile.presets.find((preset) => preset.id === profile.defaultPresetId)
  const characterPreset = override?.presetId
    ? (chosen ?? fallback)
    : scene.situation === 'default'
      ? fallback
      : chosen &&
          Object.values(chosen.slots).some((tags) => tags.positive.trim() || tags.negative.trim())
        ? chosen
        : fallback
  const preset = sharedOutfit ?? characterPreset
  const slots = sharedOutfit
    ? SLOT_DEFAULTS.map(([id, visibleFrom]) => ({ id, visibleFrom, name: '' }))
    : profile.slots
  const mode = scene.outfitMode ?? 'auto'
  const slotOverrides: Partial<Record<string, SlotOverride>> = override?.slots ?? {}
  const rows = slots.map((slot) => {
    const manual = slotOverrides[slot.id]
    const tags =
      manual?.action === 'replace' ? manual.tags : (preset?.slots[slot.id] ?? emptyOutfitTags)
    const sceneExcluded = excludedByScene(mode, outfitCategory(slot))
    const hidden = mode === 'auto' && FRAMINGS.indexOf(framing) < FRAMINGS.indexOf(slot.visibleFrom)
    const automaticState =
      hidden || sceneExcluded ? ('autoExcluded' as const) : ('autoIncluded' as const)
    const state = sceneExcluded ? ('sceneExcluded' as const) : (manual?.action ?? automaticState)
    return {
      slot,
      tags,
      state,
      included: !sceneExcluded && (manual ? manual.action !== 'exclude' : !hidden)
    }
  })
  const included = rows.filter((row) => row.included)
  function composeField(field: keyof OutfitTags) {
    const outfit = join(...included.map((row) => row.tags[field]))
    const fixed = profile.fixed[field]
    const result = applyPromptRules(
      sharedOutfit ? fixed : join(fixed, outfit),
      profile.rules[field],
      sharedOutfit ? join(scenePrompt, outfit) : scenePrompt
    )
    return sharedOutfit ? { ...result, prompt: join(result.prompt, outfit) } : result
  }
  const positive = composeField('positive')
  const negative = composeField('negative')
  const issues = inspectPromptTags(join(scenePrompt, positive.prompt))
  const negativeIssues = inspectPromptTags(negative.prompt)
  return { framing, preset, rows, positive, negative, issues, negativeIssues }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value) &&
  ![
    'constructor',
    'prototype',
    '__proto__',
    'toString',
    'valueOf',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
    '__defineGetter__',
    '__defineSetter__',
    '__lookupGetter__',
    '__lookupSetter__'
  ].includes(value)
const localId = (key: string): boolean => /^[1-9]\d{0,14}$/.test(key)
const string = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 100000
const name = (value: unknown): value is string => typeof value === 'string' && value.length <= 120
const tags = (value: unknown): value is OutfitTags =>
  isObject(value) && string(value.positive) && string(value.negative)
const framing = (value: unknown): value is Framing => FRAMINGS.some((item) => item === value)
const situation = (value: unknown): value is Situation => SITUATIONS.some((item) => item === value)
const map = (value: unknown, check: (key: string, entry: unknown) => boolean): boolean =>
  isObject(value) &&
  Object.keys(value).length <= 10000 &&
  Object.entries(value).every(([key, entry]) => check(key, entry))
const list = (value: unknown, check: (item: unknown) => boolean): boolean =>
  Array.isArray(value) && value.length <= 200 && value.every(check)
const tagList = (value: unknown): boolean => list(value, string)
const ruleList = (value: unknown): boolean =>
  list(
    value,
    (item) =>
      isObject(item) &&
      id(item.id) &&
      typeof item.enabled === 'boolean' &&
      tagList(item.whenAll) &&
      tagList(item.remove)
  )

function profile(value: unknown): boolean {
  if (!isObject(value) || !tags(value.fixed) || !id(value.defaultPresetId)) return false
  const slotIds = new Set<string>()
  const presetIds = new Set<string>()
  const validSlots = list(value.slots, (slot) => {
    if (
      !isObject(slot) ||
      !id(slot.id) ||
      slotIds.has(slot.id) ||
      !name(slot.name) ||
      !framing(slot.visibleFrom) ||
      (slot.category !== undefined &&
        !OUTFIT_CATEGORIES.some((category) => category === slot.category))
    )
      return false
    slotIds.add(slot.id)
    return true
  })
  const validPresets = list(value.presets, (preset) => {
    if (
      !isObject(preset) ||
      !id(preset.id) ||
      presetIds.has(preset.id) ||
      !name(preset.name) ||
      !map(preset.slots, (key, item) => slotIds.has(key) && tags(item))
    )
      return false
    presetIds.add(preset.id)
    return true
  })
  return (
    validSlots &&
    validPresets &&
    presetIds.has(value.defaultPresetId) &&
    isObject(value.rules) &&
    ruleList(value.rules.positive) &&
    ruleList(value.rules.negative) &&
    map(
      value.sceneOverrides,
      (key, row) =>
        localId(key) &&
        isObject(row) &&
        (row.presetId === undefined || (id(row.presetId) && presetIds.has(row.presetId))) &&
        map(
          row.slots,
          (slotId, entry) =>
            slotIds.has(slotId) &&
            isObject(entry) &&
            (entry.action === 'keep' ||
              entry.action === 'exclude' ||
              (entry.action === 'replace' && tags(entry.tags)))
        )
    )
  )
}

export function parseOutfitBundle(raw: unknown): OutfitBundle {
  const sharedIds = new Set<string>()
  const validShared =
    isObject(raw) &&
    (raw.sharedOutfits === undefined ||
      list(raw.sharedOutfits, (item) => {
        if (
          !isObject(item) ||
          !id(item.id) ||
          sharedIds.has(item.id) ||
          !name(item.name) ||
          !item.name.trim() ||
          !map(
            item.slots,
            (key, value) => SLOT_DEFAULTS.some(([slot]) => slot === key) && tags(value)
          )
        )
          return false
        sharedIds.add(item.id)
        return true
      }))
  if (
    !isObject(raw) ||
    raw.version !== 1 ||
    !validShared ||
    !map(raw.characters, (key, row) => localId(key) && profile(row)) ||
    !map(
      raw.scenes,
      (key, row) =>
        localId(key) &&
        isObject(row) &&
        (row.framing === 'auto' || framing(row.framing)) &&
        situation(row.situation) &&
        (row.sharedOutfitId === undefined ||
          (typeof row.sharedOutfitId === 'string' && sharedIds.has(row.sharedOutfitId))) &&
        (row.location === undefined ||
          (isObject(row.location) &&
            string(row.location.prompt) &&
            !!row.location.prompt.trim() &&
            tagList(row.location.remove))) &&
        (row.extraCharacterId === undefined ||
          (typeof row.extraCharacterId === 'number' &&
            Number.isSafeInteger(row.extraCharacterId) &&
            row.extraCharacterId > 0)) &&
        (row.outfitMode === undefined || SCENE_OUTFIT_MODES.some((mode) => mode === row.outfitMode))
    )
  )
    throw new Error('Invalid outfit bundle')
  return raw as unknown as OutfitBundle
}

export function pruneOutfitsJson(
  current: string | null,
  characterIds: number[],
  sceneIds: number[]
): string | null {
  if (!current || (!characterIds.length && !sceneIds.length)) return current
  try {
    const bundle = parseOutfitBundle(JSON.parse(current))
    const removedCharacters = new Set(characterIds)
    for (const id of removedCharacters) delete bundle.characters[id]
    for (const scene of Object.values(bundle.scenes)) {
      if (scene.extraCharacterId !== undefined && removedCharacters.has(scene.extraCharacterId))
        delete scene.extraCharacterId
    }
    for (const id of sceneIds) {
      delete bundle.scenes[id]
      for (const profile of Object.values(bundle.characters)) delete profile.sceneOverrides[id]
    }
    return JSON.stringify(bundle)
  } catch {
    return current
  }
}
