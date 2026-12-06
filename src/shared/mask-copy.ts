export type MaskFill = 'white' | 'black'

export interface MaskLayer {
  id: string
  name: string
  maskBase64: string
  fill: MaskFill
  visible: boolean
}

export interface MaskDraft {
  maskBase64: string
  fill: MaskFill
  layers?: MaskLayer[]
}

export function readMaskDraft(raw: string | null): MaskDraft | null {
  if (!raw) return null
  const item = JSON.parse(raw)
  if (
    !item ||
    typeof item.maskBase64 !== 'string' ||
    !item.maskBase64 ||
    (item.fill !== 'white' && item.fill !== 'black')
  )
    return null
  const layers = Array.isArray(item.layers)
    ? item.layers.filter((layer: unknown): layer is MaskLayer => {
        if (!layer || typeof layer !== 'object') return false
        const row = layer as Partial<MaskLayer>
        return (
          typeof row.id === 'string' &&
          typeof row.name === 'string' &&
          typeof row.maskBase64 === 'string' &&
          !!row.maskBase64 &&
          (row.fill === 'white' || row.fill === 'black') &&
          typeof row.visible === 'boolean'
        )
      })
    : undefined
  return { maskBase64: item.maskBase64, fill: item.fill, ...(layers?.length ? { layers } : {}) }
}

/** Only opaque white-mask pixels receive the opaque cover color. The source is never modified. */
export function applyBinaryMask(
  source: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  fill: MaskFill,
  antialiasWidth?: number
): { pixels: Uint8ClampedArray; covered: number } {
  if (source.length !== mask.length || source.length % 4 !== 0)
    throw new Error('Mask dimensions do not match')
  const pixels = new Uint8ClampedArray(source)
  const count = source.length / 4
  if (
    antialiasWidth !== undefined &&
    (!Number.isInteger(antialiasWidth) || antialiasWidth < 1 || count % antialiasWidth !== 0)
  )
    throw new Error('Invalid mask width')
  const paint = (pixel: number): boolean => mask[pixel * 4] >= 128 && mask[pixel * 4 + 3] >= 128
  const value = fill === 'white' ? 255 : 0
  let covered = 0
  let minX = Infinity,
    minY = Infinity,
    maxX = -1,
    maxY = -1
  for (let index = 0; index < count; index++) {
    if (!paint(index)) continue
    const i = index * 4
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value
    pixels[i + 3] = 255
    covered++
    if (!antialiasWidth) continue
    const x = index % antialiasWidth
    const y = Math.floor(index / antialiasWidth)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  if (antialiasWidth && covered && covered < count) {
    const width = antialiasWidth
    const height = count / width
    for (let y = Math.max(0, minY - 1); y <= Math.min(height - 1, maxY + 1); y++) {
      for (let x = Math.max(0, minX - 1); x <= Math.min(width - 1, maxX + 1); x++) {
        const index = y * width + x
        if (paint(index)) continue
        let weight = 0
        for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
          for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
            if (paint(row * width + col)) weight += row === y || col === x ? 2 : 1
          }
        }
        if (!weight) continue
        const i = index * 4
        const edge = weight / 18
        const old = (source[i + 3] / 255) * (1 - edge)
        const opacity = edge + old
        for (let channel = 0; channel < 3; channel++)
          pixels[i + channel] = (value * edge + source[i + channel] * old) / opacity
        pixels[i + 3] = opacity * 255
      }
    }
  }
  return { pixels, covered }
}

/** Round small protrusions and close tiny holes without changing a straight mask edge. */
export function smoothBinaryMask(pixels: Uint8ClampedArray, width: number, height: number): void {
  if (pixels.length !== width * height * 4) throw new Error('Mask dimensions do not match')
  const binary = new Uint8Array(width * height)
  for (let i = 0; i < binary.length; i++) binary[i] = pixels[i * 4 + 3] > 20 ? 1 : 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let covered = 0
      let count = 0
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          covered += binary[row * width + col]
          count++
        }
      }
      const index = (y * width + x) * 4
      const paint = covered * 2 === count ? binary[y * width + x] === 1 : covered * 2 > count
      pixels[index] = pixels[index + 1] = pixels[index + 2] = 255
      pixels[index + 3] = paint ? 255 : 0
    }
  }
}
