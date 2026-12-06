import { splitPlainPrompt } from './custom/prompt-rules'
import { removeComments } from './nai-presets'
import { appendPrompt } from './scene-request'

export interface CommonNegatives {
  enabled: boolean
  avoidYouth: boolean
  avoidPubicHair: boolean
  extra: string
}

export function readCommonNegatives(input: unknown): CommonNegatives {
  const value = input && typeof input === 'object' ? (input as Partial<CommonNegatives>) : {}
  return {
    enabled: value.enabled === true,
    avoidYouth: value.avoidYouth === true,
    avoidPubicHair: value.avoidPubicHair === true,
    extra: typeof value.extra === 'string' ? value.extra : ''
  }
}

export function getCommonNegativePrompt(input: unknown): string {
  const options = readCommonNegatives(input)
  if (!options.enabled) return ''
  const youth = options.avoidYouth ? 'child, loli, shota, school uniform' : ''
  const bodyHair = options.avoidPubicHair ? 'pubic hair' : ''
  return appendPrompt(appendPrompt(youth, bodyHair), removeComments(options.extra))
}

export function prependCommonNegatives(current: string, common: string): string {
  if (!common.trim()) return current
  if (!current.trim()) return common
  const commonTags = splitPlainPrompt(common)
  const localTags = splitPlainPrompt(current)
  if (!commonTags || !localTags) return appendPrompt(common, current)
  const key = (tag: string): string => tag.toLowerCase().replace(/_/g, ' ')
  const commonKeys = new Set(commonTags.map(key))
  return appendPrompt(common, localTags.filter((tag) => !commonKeys.has(key(tag))).join(', '))
}
