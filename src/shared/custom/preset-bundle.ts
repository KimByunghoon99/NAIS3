/** Versioned, standalone prompt presets. No changes to existing NAIS3 storage. */
export interface CustomPromptPreset {
  id: string
  name: string
  prompt: string
  negativePrompt: string
}

export interface CustomPresetBundle {
  version: 1
  presets: CustomPromptPreset[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Validate the entire import before returning any data. Unknown fields are discarded. */
export function parsePresetBundle(value: unknown): CustomPresetBundle {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.presets)) {
    throw new Error('Unsupported preset bundle')
  }
  const ids = new Set<string>()
  const presets = value.presets.map((item: unknown): CustomPromptPreset => {
    if (!isRecord(item)) throw new Error('Invalid preset')
    const { id, name, prompt, negativePrompt } = item
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof name !== 'string' ||
      !name.trim() ||
      typeof prompt !== 'string' ||
      typeof negativePrompt !== 'string'
    ) {
      throw new Error('Invalid preset fields')
    }
    if (ids.has(id)) throw new Error('Duplicate preset ID')
    ids.add(id)
    return { id, name, prompt, negativePrompt }
  })
  return { version: 1, presets }
}

type PresetText = Pick<CustomPromptPreset, 'name' | 'prompt' | 'negativePrompt'>

export function parsePresetBundleJson(raw: string): CustomPresetBundle {
  return parsePresetBundle(JSON.parse(raw.replace(/^\uFEFF/, '')))
}

/** Match on text because native IDs are local to each workspace. */
export function selectNewPresetTexts(
  existing: readonly PresetText[],
  incoming: CustomPresetBundle
): PresetText[] {
  const key = ({ name, prompt, negativePrompt }: PresetText) =>
    JSON.stringify([name, prompt, negativePrompt])
  const seen = new Set(existing.map(key))
  return incoming.presets
    .filter((preset) => {
      const fingerprint = key(preset)
      if (seen.has(fingerprint)) return false
      seen.add(fingerprint)
      return true
    })
    .map(({ name, prompt, negativePrompt }) => ({ name, prompt, negativePrompt }))
}

export function serializePresetTexts(presets: readonly (PresetText & { id: number })[]): string {
  return JSON.stringify(
    parsePresetBundle({
      version: 1,
      presets: presets.map(({ id, name, prompt, negativePrompt }) => ({
        id: String(id),
        name,
        prompt,
        negativePrompt
      }))
    }),
    null,
    2
  )
}

/** Keep existing entries on collision; never silently overwrite user presets. */
export function mergePresetBundles(
  existing: CustomPresetBundle,
  incoming: CustomPresetBundle
): {
  bundle: CustomPresetBundle
  skippedIds: string[]
} {
  const base = parsePresetBundle(existing)
  const next = parsePresetBundle(incoming)
  const ids = new Set(base.presets.map((preset) => preset.id))
  const skippedIds: string[] = []
  for (const preset of next.presets) {
    if (ids.has(preset.id)) skippedIds.push(preset.id)
    else {
      base.presets.push(preset)
      ids.add(preset.id)
    }
  }
  return { bundle: base, skippedIds }
}
