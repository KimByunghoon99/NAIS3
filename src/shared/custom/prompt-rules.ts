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

const normalize = (tag: string): string =>
  tag.trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ')

/** Split only plain top-level comma-separated tags. Preserve complex syntax. */
export function splitPlainPrompt(prompt: string): string[] | null {
  if (/[{}\[\]<>|:\\()\n\r]/.test(prompt)) return null
  return prompt
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

interface TagChunk {
  text: string
  key: string | null
}

const WEIGHT_OPEN = /-?\d+(?:\.\d+)?::/y
const SINGLE_WEIGHT_OPEN = /^-?\d+(?:\.\d+)?::/
const GROUP_CLOSE: Record<string, string> = { '{': '}', '[': ']', '(': ')' }

/** Only match whole tags. A group with several tags is treated as one protected chunk. */
function tagKey(text: string): string | null {
  let inner = text
  while (inner) {
    const numeric = SINGLE_WEIGHT_OPEN.exec(inner)
    if (numeric && inner.endsWith('::')) inner = inner.slice(numeric[0].length, -2).trim()
    else if (inner.startsWith('{') && inner.endsWith('}')) inner = inner.slice(1, -1).trim()
    else if (inner.startsWith('[') && inner.endsWith(']')) inner = inner.slice(1, -1).trim()
    else break
  }
  return !inner || /[,{}\[\]]|::/.test(inner) ? null : normalize(inner)
}

function parseTags(prompt: string): TagChunk[] | null {
  // Fragments, alternatives, escaped punctuation and comment lines need expansion
  // before individual tags can be classified.
  if (/[<>|\\]/.test(prompt) || /(^|\n)\s*#/.test(prompt)) return null
  const chunks: TagChunk[] = []
  const closing: string[] = []
  let start = 0
  const append = (end: number): void => {
    const text = prompt.slice(start, end).trim()
    if (text) chunks.push({ text, key: tagKey(text) })
  }

  for (let i = 0; i < prompt.length; i++) {
    const char = prompt[i]
    if (char === ',' && closing.length === 0) {
      append(i)
      start = i + 1
    } else if (GROUP_CLOSE[char]) {
      closing.push(GROUP_CLOSE[char])
    } else if (char === '}' || char === ']' || char === ')') {
      if (closing.pop() !== char) return null
    } else if (char === ':' && prompt[i + 1] === ':') {
      if (closing.pop() !== '::') return null
      i++
    } else if (char === '-' || (char >= '0' && char <= '9')) {
      WEIGHT_OPEN.lastIndex = i
      const numeric = WEIGHT_OPEN.exec(prompt)
      if (numeric) {
        if (i > 0 && !/[\s,{[(]/.test(prompt[i - 1]) && prompt.slice(i - 2, i) !== '::') return null
        closing.push('::')
        i += numeric[0].length - 1
      }
    }
  }
  if (closing.length > 0) return null
  append(prompt.length)
  return chunks
}

/** Match against the original prompt and preserve the spelling and weights of retained tags. */
export function applyPromptRules(prompt: string, rules: readonly PromptRule[]): PromptRuleResult {
  const tags = parseTags(prompt)
  if (!tags) return { prompt, removed: [], matchedRuleIds: [] }
  const original = new Set(tags.map(({ key }) => key))
  const matched = rules.filter(
    (rule) =>
      rule.enabled &&
      rule.whenAll.length > 0 &&
      rule.whenAll.every((tag) => original.has(normalize(tag)))
  )
  const removals = new Set(matched.flatMap((rule) => rule.remove.map(normalize)))
  const shouldRemove = ({ key }: TagChunk): boolean => key !== null && removals.has(key)
  const removed = tags.filter(shouldRemove).map(({ text }) => text)
  return {
    prompt: removed.length
      ? tags
          .filter((tag) => !shouldRemove(tag))
          .map(({ text }) => text)
          .join(', ')
      : prompt,
    removed,
    matchedRuleIds: matched.map((rule) => rule.id)
  }
}

export function inspectDuplicateTags(prompt: string): string[] | null {
  const tags = parseTags(prompt)
  if (!tags) return null
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const { key } of tags) {
    if (key === null) continue
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
  }
  return [...duplicates]
}

export function findDuplicateTags(prompt: string): string[] {
  return inspectDuplicateTags(prompt) ?? []
}
