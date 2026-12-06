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

it('antialiases just outside the mask without revealing pixels inside the cover', () => {
  const original = new Uint8ClampedArray(36).fill(255)
  const mask = new Uint8ClampedArray(36)
  mask.set([255, 255, 255, 255], 16)
  const result = applyBinaryMask(original, mask, 'black', 3)
  expect([...result.pixels.slice(16, 20)]).toEqual([0, 0, 0, 255])
  expect(result.pixels[4]).toBeGreaterThan(0)
  expect(result.pixels[4]).toBeLessThan(255)
  expect(result.pixels[4]).toBeLessThan(result.pixels[0])
  expect(result.covered).toBe(1)
})

it('uses a wider curve adjustment to round steps in the contour and remove thin artifacts', () => {
  const width = 128
  const height = 128
  const input = new Uint8ClampedArray(width * height * 4)
  const alpha = (x: number, y: number): number => (y * width + x) * 4 + 3
  for (let x = 32; x <= 96; x++) {
    const base = 95 + (Math.floor(x / 4) % 2 ? 7 : 0)
    for (let y = 29; y <= base; y++) input[alpha(x, y)] = 255
  }
  for (let y = 10; y < 20; y++) input[alpha(66, y)] = 255
  const light = input.slice()
  const strong = input.slice()
  const lightChanges = smoothBinaryMask(light, width, height, 1)
  const strongChanges = smoothBinaryMask(strong, width, height, 12)
  expect(strongChanges).toBeGreaterThan(lightChanges + 120)
  expect(strong[alpha(64, 62)]).toBe(255)
  expect(strong[alpha(66, 14)]).toBe(0)
  expect(strong[alpha(32, 29)]).toBe(0)
})

it('smooths three outside pixels with falling opacity and preserves opaque fill inside', () => {
  const width = 12
  const height = 9
  const source = new Uint8ClampedArray(width * height * 4).fill(255)
  const mask = new Uint8ClampedArray(source.length)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < 5; x++) mask.set([255, 255, 255, 255], (y * width + x) * 4)
  const { pixels, covered } = applyBinaryMask(source, mask, 'black', width)
  const row = 4 * width * 4
  expect([...pixels.slice(row + 16, row + 20)]).toEqual([0, 0, 0, 255])
  const bands = [5, 6, 7, 8].map((x) => pixels[row + x * 4])
  expect(bands[0]).toBeGreaterThan(0)
  expect(bands[0]).toBeLessThan(bands[1])
  expect(bands[1]).toBeLessThan(bands[2])
  expect(bands[2]).toBeLessThan(bands[3])
  expect(bands[3]).toBe(255)
  expect(covered).toBe(5 * height)
})
