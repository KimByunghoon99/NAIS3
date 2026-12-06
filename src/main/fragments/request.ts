import type { GenerationRequest } from '../../shared/types'
import { removeComments } from '../../shared/nai-presets'
import { getCommonNegativePrompt, prependCommonNegatives } from '../../shared/common-negatives'
import { isMediumEffortModel } from '../../shared/nai-models'
import {
  applyPromptRules,
  applyPromptRulesToFields,
  readPromptRules
} from '../../shared/custom/prompt-rules'
import { processWildcards, type FragmentSource } from './processor'

/** Process each queued image once; split metadata and the transmitted prompt share the result. */
export function preprocessRequest(
  request: GenerationRequest,
  source: FragmentSource
): GenerationRequest {
  const sub = (text: string): string => processWildcards(removeComments(text), source)
  const { promptCleanup, commonNegatives, ...requestForGeneration } = request
  const positiveRules = readPromptRules(promptCleanup?.positive)
  const negativeRules = readPromptRules(promptCleanup?.negative)
  const parts = request.promptParts
    ? applyPromptRulesToFields(
        [request.promptParts.base, request.promptParts.additional, request.promptParts.detail].map(
          sub
        ),
        positiveRules
      )
    : undefined
  const promptParts = parts ? { base: parts[0], additional: parts[1], detail: parts[2] } : undefined
  const negative = applyPromptRules(sub(request.negativePrompt), negativeRules).prompt
  const common = isMediumEffortModel(request.model)
    ? ''
    : sub(getCommonNegativePrompt(commonNegatives))
  return {
    ...requestForGeneration,
    prompt: parts
      ? parts.filter((part) => part.trim()).join(', ')
      : applyPromptRules(sub(request.prompt), positiveRules).prompt,
    negativePrompt: prependCommonNegatives(negative, common),
    promptParts,
    characterPrompts: request.characterPrompts.map((character) => ({
      ...character,
      prompt: sub(character.prompt),
      negativePrompt: sub(character.negativePrompt)
    }))
  }
}
