import { MAX_COMPARISON_PROFILES } from '@shared/artist-comparison'
import type { GenerationRequest, PromptPreset, Scene } from '@shared/types'
import { applySceneRequest } from '@shared/scene-request'
import { generationPatchForPreset } from './prompt-presets-store'

export function createArtistComparisonRequests(
  presets: readonly PromptPreset[],
  base: GenerationRequest,
  seed: number,
  scene?: Scene
): GenerationRequest[] {
  if (presets.length < 2 || presets.length > MAX_COMPARISON_PROFILES)
    throw new Error('Artist comparisons require two to four profiles')
  if (new Set(presets.map((preset) => preset.id)).size !== presets.length)
    throw new Error('Select each artist profile once')
  const { source: _source, sceneId: _sceneId, ...textBase } = base
  return presets.map((preset) => {
    const request: GenerationRequest = {
      ...textBase,
      ...generationPatchForPreset(preset, textBase.model),
      seed,
      // Match framing so a change of aspect ratio is not mistaken for a style change.
      width: base.width,
      height: base.height
    }
    if (!base.promptParts) delete request.promptParts
    return scene ? applySceneRequest(request, scene) : request
  })
}
