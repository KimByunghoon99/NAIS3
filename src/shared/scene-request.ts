import {
  automaticScene,
  COMMON_LOCATION_TAGS,
  composeOutfit,
  convertOutfitProfile
} from './character-outfits'
import { parseTags, removePromptTags } from './custom/prompt-rules'
import type { GenerationRequest, Scene, SceneReservation } from './types'

export function appendPrompt(base: string, add: string): string {
  const b = base.trim().replace(/,\s*$/, '')
  const a = add.trim().replace(/^,\s*/, '')
  if (!b) return a
  if (!a) return b
  return `${b}, ${a}`
}

export function applySceneRequest(
  base: GenerationRequest,
  scene: Pick<Scene, 'id' | 'prompt' | 'negativePrompt' | 'width' | 'height'>
): GenerationRequest {
  const { outfitRequest, ...request } = base
  const sceneOutfit = outfitRequest?.scenes[scene.id] ?? automaticScene
  const sharedOutfit = outfitRequest?.sharedOutfits?.find(
    (item) => item.id === sceneOutfit.sharedOutfitId
  )
  const location = sceneOutfit.location
  const remove = location
    ? [
        ...COMMON_LOCATION_TAGS,
        ...location.remove,
        ...(parseTags(location.prompt)?.flatMap(({ key }) => (key ? [key] : [])) ?? [])
      ]
    : []
  const clean = (text: string): string => (location ? removePromptTags(text, remove) : text)
  const scenePrompt = location ? appendPrompt(clean(scene.prompt), location.prompt) : scene.prompt
  const extra =
    sceneOutfit.extraCharacterId === undefined
      ? undefined
      : outfitRequest?.extraCharacters?.[sceneOutfit.extraCharacterId]
  const candidates = extra ? [...base.characterPrompts, extra.character] : base.characterPrompts
  const characterPrompts = outfitRequest
    ? candidates.map((character, index) => {
        const profile =
          (index < base.characterPrompts.length ? outfitRequest.profiles[index] : extra?.profile) ??
          (sharedOutfit || (sceneOutfit.outfitMode && sceneOutfit.outfitMode !== 'auto')
            ? convertOutfitProfile(character)
            : null)
        if (!profile) return character
        const result = composeOutfit(profile, sceneOutfit, scene.id, scenePrompt, sharedOutfit)
        return {
          ...character,
          prompt: result.positive.prompt,
          negativePrompt: result.negative.prompt
        }
      })
    : base.characterPrompts
  const promptParts = base.promptParts && {
    ...base.promptParts,
    ...(location
      ? { base: clean(base.promptParts.base), additional: clean(base.promptParts.additional) }
      : {}),
    detail: appendPrompt(clean(base.promptParts.detail), scenePrompt)
  }
  return {
    ...request,
    characterPrompts,
    prompt:
      location && promptParts
        ? Object.values(promptParts)
            .filter((part) => part.trim())
            .join(', ')
        : appendPrompt(clean(base.prompt), scenePrompt),
    negativePrompt: appendPrompt(base.negativePrompt, scene.negativePrompt),
    promptParts,
    width: base.source ? base.width : scene.width,
    height: base.source ? base.height : scene.height,
    sceneId: scene.id
  }
}

/** Preserve cast-major ordering and reset the locked seed offset for each scene. */
export function planSceneReservations(
  scenes: Scene[],
  casts: { castId: string; request: GenerationRequest }[],
  seedLocked: boolean,
  randomSeed: () => number
): {
  requests: GenerationRequest[]
  reservations: SceneReservation[]
  remaining: Map<number, Record<string, number>>
} {
  const requests: GenerationRequest[] = []
  const reservations: SceneReservation[] = []
  const remaining = new Map(scenes.map((scene) => [scene.id, { ...scene.reserves }]))
  const seen = new Set<string>()
  for (const { castId, request } of casts) {
    if (seen.has(castId)) throw new Error('Duplicate reservation cast')
    seen.add(castId)
    for (const scene of scenes) {
      const count = scene.reserves[castId] ?? 0
      if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid reservation count')
      const base = applySceneRequest(request, scene)
      for (let i = 0; i < count; i++) {
        requests.push({
          ...base,
          seed: seedLocked && request.seed >= 0 ? (request.seed + i) % 4294967296 : randomSeed()
        })
        reservations.push({ sceneId: scene.id, castId })
      }
      delete remaining.get(scene.id)![castId]
    }
  }
  return { requests, reservations, remaining }
}
