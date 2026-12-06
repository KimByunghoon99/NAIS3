export type RegionPreference = 'cover' | 'keep'
export type RegionExample = { label: RegionPreference; features: number[] }

export const REGION_FEATURE_COUNT = 256

function similarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0
  let squareA = 0
  let squareB = 0
  for (let i = 0; i < REGION_FEATURE_COUNT; i++) {
    dot += a[i] * b[i]
    squareA += a[i] ** 2
    squareB += b[i] ** 2
  }
  return squareA && squareB ? dot / Math.sqrt(squareA * squareB) : 0
}

export function readRegionExamples(value: unknown): RegionExample[] {
  if (!Array.isArray(value)) return []
  return value.slice(-120).filter((item): item is RegionExample =>
    (item?.label === 'cover' || item?.label === 'keep') && validRegionFeatures(item.features)
  )
}

export function validRegionFeatures(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === REGION_FEATURE_COUNT &&
    value.every((part) => typeof part === 'number' && Number.isFinite(part))
}

export function rememberRegionExample(
  examples: readonly RegionExample[],
  example: RegionExample
): RegionExample[] {
  const distinct = examples.filter((existing) => similarity(existing.features, example.features) < 0.99999)
  const previous = distinct.filter((existing) => existing.label !== example.label)
  const sameLabel = distinct.filter((existing) => existing.label === example.label).slice(-59)
  return [...previous, ...sameLabel, example]
}

export function inferRegionPreference(
  features: readonly number[],
  examples: readonly RegionExample[]
): RegionPreference | null {
  const cover = examples.filter((example) => example.label === 'cover')
  const keep = examples.filter((example) => example.label === 'keep')
  if (cover.length < 2 || keep.length < 2) return null

  const averageNearest = (group: RegionExample[]): number => {
    const sorted = group.map((example) => similarity(features, example.features)).sort((a, b) => b - a)
    return (sorted[0] + sorted[1]) / 2
  }
  const positive = averageNearest(cover)
  const negative = averageNearest(keep)
  if (Math.max(positive, negative) < 0.75 || Math.abs(positive - negative) < 0.12) return null
  return positive > negative ? 'cover' : 'keep'
}
