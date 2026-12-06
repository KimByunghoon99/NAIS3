import { appendPrompt } from './scene-request'
import type { CharacterCardPatch } from './types'

export const CHARACTER_PROMPT_SLOT_KEYS = [
  'appearance',
  'hair',
  'outfit',
  'expression',
  'pose'
] as const
export type CharacterPromptSlot = (typeof CHARACTER_PROMPT_SLOT_KEYS)[number]
export type CharacterPromptSlots = Record<CharacterPromptSlot, string>

export function readCharacterPromptSlots(value: unknown): CharacterPromptSlots | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const slots = value as Record<string, unknown>
  if (!CHARACTER_PROMPT_SLOT_KEYS.every((key) => typeof slots[key] === 'string')) return null
  return Object.fromEntries(
    CHARACTER_PROMPT_SLOT_KEYS.map((key) => [key, slots[key]])
  ) as CharacterPromptSlots
}

export function mergeCharacterPromptSlots(slots: CharacterPromptSlots): string {
  return CHARACTER_PROMPT_SLOT_KEYS.map((key) => slots[key])
    .filter((part) => part.trim())
    .reduce((left, right) => {
      if (!left) return right
      // Keep comment lines distinct when two editor fields are joined.
      const trailingComment = /(^|\n)\s*#[^\r\n]*$/.test(left)
      const leadingComment = right.trimStart().startsWith('#')
      if (trailingComment || leadingComment) {
        return left + (trailingComment ? '\n' : '') + ',' + (leadingComment ? '\n' : ' ') + right
      }
      return appendPrompt(left, right)
    }, '')
}

/** Keep flat prompt consumers, old backups, and the optional editable slots in sync. */
export function resolveCharacterPromptPatch(patch: CharacterCardPatch): CharacterCardPatch {
  if (patch.promptSlots !== undefined) {
    const slots = readCharacterPromptSlots(patch.promptSlots)
    return slots
      ? { ...patch, promptSlots: slots, prompt: mergeCharacterPromptSlots(slots) }
      : { ...patch, promptSlots: null }
  }
  return patch.prompt === undefined ? patch : { ...patch, promptSlots: null }
}
