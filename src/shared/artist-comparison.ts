import type { GenerationRequest } from './types'

export const MAX_COMPARISON_PROFILES = 4

export function isComparisonBatch(input: unknown): input is GenerationRequest[] {
  if (!Array.isArray(input) || input.length < 2 || input.length > MAX_COMPARISON_PROFILES)
    return false
  const first = input[0]
  if (!first || !Number.isSafeInteger(first.seed) || first.seed < 0 || first.seed > 0xffffffff)
    return false
  return input.every(
    (item) =>
      item &&
      item.seed === first.seed &&
      typeof item.prompt === 'string' &&
      typeof item.negativePrompt === 'string' &&
      typeof item.model === 'string' &&
      Array.isArray(item.characterPrompts)
  )
}
