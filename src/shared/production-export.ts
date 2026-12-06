import { normalizeAssetCode } from './scene-assets'

export function normalizeOutfitCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  if (
    !/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(code) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(code)
  )
    return null
  return code
}

export function numberProductionExports(
  assetCodes: readonly (string | null | undefined)[],
  mode: 'sequence' | 'scene',
  start: number
): (string | null)[] {
  if (mode === 'sequence') {
    if (!Number.isSafeInteger(start) || start < 1 || start + assetCodes.length - 1 > 999999)
      throw new Error('Invalid starting number')
    return assetCodes.map((_, index) => String(start + index))
  }
  const occupied = new Set(
    assetCodes.flatMap((code) => normalizeAssetCode(code)?.toLowerCase() ?? [])
  )
  const assigned = new Set<string>()
  return assetCodes.map((code) => {
    const base = normalizeAssetCode(code)
    if (!base) return null
    let name = base
    const key = base.toLowerCase()
    if (assigned.has(key)) {
      let suffix = 2
      while (occupied.has((base + '_' + suffix).toLowerCase())) suffix++
      name = base + '_' + suffix
      occupied.add(name.toLowerCase())
    }
    assigned.add(key)
    return name
  })
}

/** Normalize the alpha LSB. This erases the bit stream used by NovelAI's hidden PNG metadata. */
export function clearAlphaMetadata(pixels: Uint8Array | Uint8ClampedArray): void {
  for (let index = 3; index < pixels.length; index += 4) {
    const alpha = pixels[index]
    pixels[index] = (alpha & 254) | (alpha >>> 7)
  }
}

export function parseProductionRules(text: string): Map<string, string> {
  const rules = new Map<string, string>()
  const values = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  for (const raw of values) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf('=')
    const key = line.slice(0, separator).trim().toLowerCase()
    const code = normalizeAssetCode(line.slice(separator + 1))
    if (separator < 1 || !key || !code) throw new Error('Invalid numbering rule')
    const previous = rules.get(key)
    if (previous && previous !== code) throw new Error('Conflicting numbering rules')
    rules.set(key, code)
  }
  return rules
}

export function matchingProductionCode(
  rules: ReadonlyMap<string, string>,
  name: string,
  prompt?: string
): string | null {
  const stem = name
    .trim()
    .toLowerCase()
    .replace(/\.(?:png|webp|jpe?g)$/i, '')
  const exact = rules.get(stem)
  if (exact) return exact
  if (!prompt) return null
  const candidates = new Set<string>()
  const tokens = new Set(
    prompt
      .toLowerCase()
      .split(/[\r\n,]+/)
      .map((token) => token.trim())
  )
  for (const token of tokens) {
    const code = rules.get(token)
    if (code) candidates.add(code)
  }
  return candidates.size === 1 ? [...candidates][0] : null
}
