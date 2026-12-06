import { expect, it } from 'vitest'
import { applyBinaryMask, readMaskDraft, smoothBinaryMask } from '../src/shared/mask-copy'

it('makes only selected pixels opaque in a copy and leaves the source unchanged', () => {
  const original = new Uint8ClampedArray([21, 23, 50, 200, 87, 22, 91, 190])
  const mask = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255])
  expect([...applyBinaryMask(original, mask, 'black').pixels]).toEqual([
    0, 0, 0, 255, 87, 22, 91, 190
  ])
  expect([...applyBinaryMask(original, mask, 'white').pixels]).toEqual([
    255, 255, 255, 255, 87, 22, 91, 190
  ])
  expect([...original]).toEqual([21, 23, 50, 200, 87, 22, 91, 190])
})

it('round trips only the draft mask and chosen color, without embedding the original', () => {
  const draft = { maskBase64: 'mask-png', fill: 'white' }
  expect(readMaskDraft(JSON.stringify({ ...draft, imageBase64: 'source' }))).toEqual(draft)
  expect(readMaskDraft(JSON.stringify({ ...draft, fill: 'transparent' }))).toBeNull()
})

it('smooths a pinhole without changing the straight half-plane boundary', () => {
  const width = 9,
    height = 9
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < 5; x++) pixels[(y * width + x) * 4 + 3] = 255
  pixels[(4 * width + 2) * 4 + 3] = 0
  smoothBinaryMask(pixels, width, height)
  expect(pixels[(4 * width + 2) * 4 + 3]).toBe(255)
  expect(pixels[(4 * width + 4) * 4 + 3]).toBe(255)
  expect(pixels[(4 * width + 5) * 4 + 3]).toBe(0)
})
