export type MaskFill = 'white' | 'black'

export interface MaskDraft {
  maskBase64: string
  fill: MaskFill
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
  return { maskBase64: item.maskBase64, fill: item.fill }
}

/** Only opaque white-mask pixels receive the opaque cover color. The source is never modified. */
export function applyBinaryMask(
  source: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  fill: MaskFill
): { pixels: Uint8ClampedArray; covered: number } {
  if (source.length !== mask.length || source.length % 4 !== 0)
    throw new Error('Mask dimensions do not match')
  const pixels = new Uint8ClampedArray(source)
  let covered = 0
  for (let i = 0; i < pixels.length; i += 4) {
    if (mask[i] < 128 || mask[i + 3] < 128) continue
    const value = fill === 'white' ? 255 : 0
    pixels[i] = value
    pixels[i + 1] = value
    pixels[i + 2] = value
    pixels[i + 3] = 255
    covered++
  }
  return { pixels, covered }
}
