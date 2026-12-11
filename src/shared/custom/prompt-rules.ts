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

export function parseTags(prompt: string, preserveFragments = false): TagChunk[] | null {
  // Fragments, alternatives, escaped punctuation and comment lines need expansion
  // before individual tags can be classified.
  const unsupported = preserveFragments ? /[|\\]/ : /[<>|\\]/
  if (unsupported.test(prompt) || /(^|\n)\s*#/.test(prompt)) return null
  const chunks: TagChunk[] = []
  const closing: string[] = []
  let start = 0
  const append = (end: number): void => {
    const text = prompt.slice(start, end).trim()
    if (text) chunks.push({ text, key: tagKey(text) })
  }

  for (let i = 0; i < prompt.length; i++) {
    const char = prompt[i]
    if (preserveFragments && char === '<') {
      const end = prompt.indexOf('>', i + 1)
      if (end === -1) return null
      i = end
    } else if (char === ',' && closing.length === 0) {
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

export type PromptRuleScope = 'positive' | 'negative'

export function readPromptRules(input: unknown): PromptRule[] {
  if (!Array.isArray(input)) return []
  const strings = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((tag) => typeof tag === 'string' && tag.trim() !== '')
  return input.filter(
    (rule): rule is PromptRule =>
      rule &&
      typeof rule === 'object' &&
      typeof rule.id === 'string' &&
      typeof rule.enabled === 'boolean' &&
      strings(rule.whenAll) &&
      strings(rule.remove)
  )
}

function matchRules(chunks: TagChunk[], rules: readonly PromptRule[]): PromptRule[] {
  const original = new Set(chunks.map(({ key }) => key))
  return rules.filter(
    (rule) =>
      rule.enabled &&
      rule.whenAll.length > 0 &&
      rule.whenAll.every((tag) => original.has(normalize(tag)))
  )
}

function cleanTags(
  prompt: string,
  chunks: TagChunk[],
  remove: Set<string>
): Omit<PromptRuleResult, 'matchedRuleIds'> {
  const shouldRemove = ({ key }: TagChunk): boolean => key !== null && remove.has(key)
  const removed = chunks.filter(shouldRemove).map(({ text }) => text)
  return {
    prompt: removed.length
      ? chunks
          .filter((tag) => !shouldRemove(tag))
          .map(({ text }) => text)
          .join(', ')
      : prompt,
    removed
  }
}

/** Remove exact standalone tags without rewriting protected groups. */
export function removePromptTags(prompt: string, tags: readonly string[]): string {
  const parsed = parseTags(prompt, true)
  return parsed ? cleanTags(prompt, parsed, new Set(tags.map(normalize))).prompt : prompt
}

/** Match against the original prompt and preserve the spelling and weights of retained tags. */
export function applyPromptRules(
  prompt: string,
  rules: readonly PromptRule[],
  context = ''
): PromptRuleResult {
  if (!rules.length) return { prompt, removed: [], matchedRuleIds: [] }
  const tags = parseTags(prompt)
  if (!tags) return { prompt, removed: [], matchedRuleIds: [] }
  const matched = matchRules([...tags, ...(parseTags(context) ?? [])], rules)
  return {
    ...cleanTags(prompt, tags, new Set(matched.flatMap((rule) => rule.remove.map(normalize)))),
    matchedRuleIds: matched.map((rule) => rule.id)
  }
}

/** Evaluate conditions across the split prompt while keeping each retained tag in its field. */
export function applyPromptRulesToFields(
  prompts: readonly string[],
  rules: readonly PromptRule[]
): string[] {
  if (!rules.length) return [...prompts]
  const fields: TagChunk[][] = []
  for (const prompt of prompts) {
    const parsed = parseTags(prompt)
    if (!parsed) return [...prompts]
    fields.push(parsed)
  }
  const matched = matchRules(fields.flat(), rules)
  const remove = new Set(matched.flatMap((rule) => rule.remove.map(normalize)))
  return prompts.map((prompt, index) => cleanTags(prompt, fields[index], remove).prompt)
}

const CONFLICT_GROUPS = [
  ['closed eyes', 'eyes closed', 'open eyes', 'eyes open'],
  ['closed mouth', 'open mouth'],
  ['front view', 'from behind'],
  ['standing', 'sitting', 'lying'],
  ['upper body', 'full body']
] as const

export function inspectPromptTags(
  prompt: string
): { duplicates: string[]; conflicts: string[][] } | null {
  const tags = parseTags(prompt)
  if (!tags) return null
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const { key } of tags) {
    if (key === null) continue
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
  }
  const conflicts: string[][] = CONFLICT_GROUPS.map((group) =>
    group.filter((tag) => seen.has(tag))
  ).filter(
    (group) =>
      group.length > 1 &&
      !group.every((tag) => tag === 'closed eyes' || tag === 'eyes closed') &&
      !group.every((tag) => tag === 'open eyes' || tag === 'eyes open')
  )
  if (seen.has('solo')) {
    const multi = [...seen].filter((tag) => /^(?:[2-9]|[1-9]\d+)(?:girls|boys|others)$/.test(tag))
    if (multi.length) conflicts.push(['solo', ...multi])
  }
  return { duplicates: [...duplicates], conflicts }
}

export function inspectDuplicateTags(prompt: string): string[] | null {
  return inspectPromptTags(prompt)?.duplicates ?? null
}

export function findDuplicateTags(prompt: string): string[] {
  return inspectDuplicateTags(prompt) ?? []
}
