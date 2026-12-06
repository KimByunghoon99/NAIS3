import { clearAlphaMetadata } from '@shared/production-export'
import { validCoverSize } from '@shared/cover-layout'
import { applyBinaryMask, type MaskDraft, type MaskLayer } from '@shared/mask-copy'
import { decodeImageBase64, base64ToBytes } from './decode-image'
import type { RegionMask } from './region-client'

export interface MaskSource {
  base64: string
  width: number
  height: number
  key: string
}

export async function openMaskSource(path: string): Promise<MaskSource> {
  const source = await window.nais.invoke('images:readForSource', { filePath: path })
  if ('error' in source) throw new Error(source.error)
  if (!validCoverSize(source.width, source.height)) throw new Error('Unsupported image size')
  const fingerprint = await crypto.subtle.digest('SHA-256', base64ToBytes(source.base64))
  const key =
    'studio_mask:' +
    [...new Uint8Array(fingerprint)].map((digit) => digit.toString(16).padStart(2, '0')).join('')
  return { ...source, key }
}

export async function regionMaskData(
  region: RegionMask,
  previous?: MaskDraft | null
): Promise<string> {
  const canvas = document.createElement('canvas')
  const { width, height } = region
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  const overlay = context.createImageData(width, height)
  const old = previous ? await decodeImageBase64(previous.maskBase64, width, height) : null
  for (let index = 0; index < region.data.length; index++) {
    const i = index * 4
    const value = region.data[index] || (old?.data[i] ?? 0) >= 128 ? 255 : 0
    overlay.data.set([value, value, value, 255], i)
  }
  context.putImageData(overlay, 0, 0)
  return canvas.toDataURL('image/png').split(',')[1]
}

export async function composeMaskDraft(
  width: number,
  height: number,
  layers: MaskLayer[]
): Promise<MaskDraft> {
  const data = new Uint8Array(width * height)
  for (const layer of layers) {
    if (!layer.visible) continue
    const mask = await decodeImageBase64(layer.maskBase64, width, height)
    for (let i = 0; i < data.length; i++) {
      if (mask.data[i * 4] >= 128 && mask.data[i * 4 + 3] >= 128) data[i] = 1
    }
  }
  return {
    maskBase64: await regionMaskData({ width, height, data }),
    fill: layers[0]?.fill ?? 'white',
    layers
  }
}

export async function maskedPixels(
  source: MaskSource,
  draft: MaskDraft
): Promise<ReturnType<typeof applyBinaryMask>> {
  const { width, height } = source
  const image = await decodeImageBase64(source.base64, width, height)
  let result: ReturnType<typeof applyBinaryMask> = { pixels: image.data, covered: 0 }
  const layers = draft.layers ?? [{ ...draft, visible: true }]
  for (const layer of layers) {
    if (!layer.visible) continue
    const mask = await decodeImageBase64(layer.maskBase64, width, height)
    const applied = applyBinaryMask(result.pixels, mask.data, layer.fill, width)
    result = { pixels: applied.pixels, covered: result.covered + applied.covered }
  }
  return result
}

export async function renderProductionCopy(
  source: MaskSource,
  draft: MaskDraft | null,
  format: 'png' | 'webp'
): Promise<Blob | null> {
  const { width, height } = source
  const result = draft
    ? await maskedPixels(source, draft)
    : { pixels: (await decodeImageBase64(source.base64, width, height)).data, covered: 0 }
  if (draft && !result.covered) return null
  clearAlphaMetadata(result.pixels)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas
    .getContext('2d')!
    .putImageData(new ImageData(new Uint8ClampedArray(result.pixels), width, height), 0, 0)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/' + format, 0.95)
  )
  if (blob?.type !== 'image/' + format) throw new Error('Could not encode the selected format')
  return blob
}
