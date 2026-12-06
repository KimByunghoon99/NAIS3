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

const EDGE_KERNEL = [1, 6, 15, 20, 15, 6, 1] as const
const EDGE_RADIUS = 3
const EDGE_WEIGHT = 64 * 64

/** Visit only pixels just outside the original mask, with a smooth opacity falloff. */
export function forEachMaskFringe(
  width: number,
  height: number,
  isCovered: (index: number) => boolean,
  visit: (index: number, opacity: number) => void
): void {
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isCovered(y * width + x)) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < 0) return
  const minX = Math.max(0, left - EDGE_RADIUS)
  const maxX = Math.min(width - 1, right + EDGE_RADIUS)
  const minY = Math.max(0, top - EDGE_RADIUS)
  const maxY = Math.min(height - 1, bottom + EDGE_RADIUS)
  const span = maxX - minX + 1
  const horizontal = new Uint8Array(span * (maxY - minY + 1))

  for (let y = top; y <= bottom; y++) {
    for (let x = minX; x <= maxX; x++) {
      let sum = 0
      for (let offset = -EDGE_RADIUS; offset <= EDGE_RADIUS; offset++) {
        const column = x + offset
        if (column >= left && column <= right && isCovered(y * width + column))
          sum += EDGE_KERNEL[offset + EDGE_RADIUS]
      }
      horizontal[(y - minY) * span + x - minX] = sum
    }
  }
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const index = y * width + x
      if (isCovered(index)) continue
      let sum = 0
      for (let offset = -EDGE_RADIUS; offset <= EDGE_RADIUS; offset++) {
        const row = y + offset
        if (row >= top && row <= bottom)
          sum += EDGE_KERNEL[offset + EDGE_RADIUS] * horizontal[(row - minY) * span + x - minX]
      }
      if (sum) visit(index, sum / EDGE_WEIGHT)
    }
  }
}

/** Apply opaque fill inside the binary mask and optional soft coverage along its exterior. */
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
  for (let index = 0; index < count; index++) {
    if (!paint(index)) continue
    const i = index * 4
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value
    pixels[i + 3] = 255
    covered++
  }

  if (antialiasWidth && covered && covered < count) {
    forEachMaskFringe(antialiasWidth, count / antialiasWidth, paint, (index, edge) => {
      const i = index * 4
      const old = (source[i + 3] / 255) * (1 - edge)
      const opacity = edge + old
      for (let channel = 0; channel < 3; channel++)
        pixels[i + channel] = (value * edge + source[i + channel] * old) / opacity
      pixels[i + 3] = opacity * 255
    })
  }
  return { pixels, covered }
}

function blurMaskLines(
  source: Float32Array,
  target: Float32Array,
  lineCount: number,
  lineLength: number,
  lineStep: number,
  pixelStep: number,
  radius: number
): void {
  const divisor = 2 * radius + 1
  for (let line = 0; line < lineCount; line++) {
    const start = line * lineStep
    let sum = source[start] * radius
    for (let index = 0; index <= radius; index++) {
      sum += source[start + Math.min(index, lineLength - 1) * pixelStep]
    }
    for (let index = 0; index < lineLength; index++) {
      target[start + index * pixelStep] = sum / divisor
      const leading = Math.min(lineLength - 1, index + radius + 1)
      const trailing = Math.max(0, index - radius)
      sum += source[start + leading * pixelStep] - source[start + trailing * pixelStep]
    }
  }
}

/** Smooth the outline of a binary mask with a separable Gaussian approximation. */
export function smoothBinaryMask(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  strength = 1
): number {
  if (pixels.length !== width * height * 4) throw new Error('Mask dimensions do not match')
  const radius = Number.isFinite(strength) ? Math.max(1, Math.min(32, Math.round(strength))) : 1
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] <= 20) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  if (right === -1) return 0

  const passes = 3
  const margin = radius * passes + 1
  left = Math.max(0, left - margin)
  top = Math.max(0, top - margin)
  right = Math.min(width - 1, right + margin)
  bottom = Math.min(height - 1, bottom + margin)
  const boxWidth = right - left + 1
  const boxHeight = bottom - top + 1
  const values = new Float32Array(boxWidth * boxHeight)
  const temporary = new Float32Array(values.length)
  for (let row = 0; row < boxHeight; row++) {
    for (let column = 0; column < boxWidth; column++) {
      const i = ((top + row) * width + left + column) * 4 + 3
      values[row * boxWidth + column] = pixels[i] > 20 ? 1 : 0
    }
  }
  for (let pass = 0; pass < passes; pass++) {
    blurMaskLines(values, temporary, boxHeight, boxWidth, boxWidth, 1, radius)
    blurMaskLines(temporary, values, boxWidth, boxHeight, 1, boxWidth, radius)
  }
  const threshold = 0.46
  if (!values.some((value) => value >= threshold)) return 0

  let changed = 0
  for (let row = 0; row < boxHeight; row++) {
    for (let column = 0; column < boxWidth; column++) {
      const i = ((top + row) * width + left + column) * 4
      const paint = values[row * boxWidth + column] >= threshold
      if (pixels[i + 3] > 20 === paint) continue
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 255
      pixels[i + 3] = paint ? 255 : 0
      changed++
    }
  }
  return changed
}
