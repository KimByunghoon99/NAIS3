import type { GenerationRequest } from '../../shared/types'
import { removeComments } from '../../shared/nai-presets'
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
  const { promptCleanup, ...requestForGeneration } = request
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
  return {
    ...requestForGeneration,
    prompt: parts
      ? parts.filter((part) => part.trim()).join(', ')
      : applyPromptRules(sub(request.prompt), positiveRules).prompt,
    negativePrompt: applyPromptRules(sub(request.negativePrompt), negativeRules).prompt,
    promptParts,
    characterPrompts: request.characterPrompts.map((character) => ({
      ...character,
      prompt: sub(character.prompt),
      negativePrompt: sub(character.negativePrompt)
    }))
  }
}
