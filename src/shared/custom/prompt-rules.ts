export interface PromptRule {
  id: string
  enabled: boolean
  whenAll: string[]
  remove: string[]
}

export interface PromptRuleResult {
  prompt: string
  removed: string[]
  matchedRuleIds: string[]
}

const normalize = (tag: string): string => tag.trim().toLowerCase().replace(/_/g, ' ')

/** Split only plain top-level comma-separated tags. Preserve complex syntax. */
export function splitPlainPrompt(prompt: string): string[] | null {
  if (/[{}\[\]<>|:\\()\n\r]/.test(prompt)) return null
  return prompt.split(',').map((tag) => tag.trim()).filter(Boolean)
}

/** Pure, non-destructive, exact-tag matching. Complex prompts are left unchanged. */
export function applyPromptRules(prompt: string, rules: readonly PromptRule[]): PromptRuleResult {
  const tags = splitPlainPrompt(prompt)
  const unchanged = { prompt, removed: [], matchedRuleIds: [] }
  if (!tags) return unchanged
  const original = new Set(tags.map(normalize))
  const matched = rules.filter((rule) =>
    rule.enabled && rule.whenAll.length > 0 &&
    rule.whenAll.every((tag) => original.has(normalize(tag)))
  )
  const removals = new Set(matched.flatMap((rule) => rule.remove.map(normalize)))
  const removed = tags.filter((tag) => removals.has(normalize(tag)))
  return {
    prompt: removed.length ? tags.filter((tag) => !removals.has(normalize(tag))).join(', ') : prompt,
    removed,
    matchedRuleIds: matched.map((rule) => rule.id)
  }
}

export function findDuplicateTags(prompt: string): string[] {
  const tags = splitPlainPrompt(prompt)
  if (!tags) return []
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const tag of tags.map(normalize)) {
    if (seen.has(tag)) duplicates.add(tag)
    seen.add(tag)
  }
  return [...duplicates]
}
