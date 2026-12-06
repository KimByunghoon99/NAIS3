export const DEFAULT_ASSET_TARGET = 1
export const MAX_ASSET_TARGET = 99

export function normalizeAssetCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  return /^\d[0-9A-Za-z]*(?:[_-][0-9A-Za-z]+)*$/.test(code) && code.length <= 24 ? code : null
}

export function sceneNameAssetCode(name: string): string | null {
  const match = /^(\d{1,6}[A-Za-z]?(?:_\d{1,6})?)(?=[_\s.)-]|$)/.exec(name.trim())
  return match ? normalizeAssetCode(match[1]) : null
}

export function readAssetTarget(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_ASSET_TARGET
    ? value
    : undefined
}

export function sceneAssetFileNames(value: unknown, count: number): string[] | null {
  const code = normalizeAssetCode(value)
  if (!code || !Number.isSafeInteger(count) || count < 0) return null
  return Array.from({ length: count }, (_, index) =>
    index === 0 ? `${code}.webp` : `${code}_${index + 1}.webp`
  )
}
