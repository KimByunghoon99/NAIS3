export type CoverFormat = 'png' | 'webp'
export interface CoverSize {
  width: number
  height: number
}
export interface CoverRect extends CoverSize {
  x: number
  y: number
}
export interface CoverSizePreset extends CoverSize {
  id: string
  name: string
  platform?: string
}

export const COVER_SIZES_SETTING = 'studio_cover_sizes'
export const MAX_COVER_SIDE = 4096

export function validCoverSize(width: unknown, height: unknown): boolean {
  const side = (size: unknown) =>
    typeof size === 'number' && Number.isInteger(size) && size >= 64 && size <= MAX_COVER_SIDE
  return side(width) && side(height)
}

const unit = (value: number): number => Math.max(0, Math.min(1, value))

export function coverCrop(
  source: CoverSize,
  target: CoverSize,
  focusX: number,
  focusY: number
): CoverRect {
  const ratio = target.width / target.height
  const width = Math.min(source.width, source.height * ratio)
  const height = Math.min(source.height, source.width / ratio)
  return {
    width,
    height,
    x: (source.width - width) * unit(focusX),
    y: (source.height - height) * unit(focusY)
  }
}

export function coverLogoRect(
  target: CoverSize,
  logo: CoverSize,
  scale: number,
  x: number,
  y: number
): CoverRect {
  const width = Math.min(target.width * unit(scale), target.height * (logo.width / logo.height))
  const height = width * (logo.height / logo.width)
  return {
    width,
    height,
    x: (target.width - width) * unit(x),
    y: (target.height - height) * unit(y)
  }
}

export function readCoverSizes(raw: string | null): CoverSizePreset[] {
  if (raw === null) return []
  const data = JSON.parse(raw)
  if (!Array.isArray(data)) throw new Error('Invalid cover sizes')
  return data.filter(
    (item): item is CoverSizePreset =>
      item &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      item.name.trim() !== '' &&
      (item.platform === undefined || typeof item.platform === 'string') &&
      validCoverSize(item.width, item.height)
  )
}
