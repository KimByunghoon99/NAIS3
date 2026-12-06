import { expect, it } from 'vitest'
import {
  coverCrop,
  coverLogoRect,
  readCoverSizes,
  validCoverSize
} from '../src/shared/cover-layout'

it('crops a wide source without stretching and honors the chosen horizontal focus', () => {
  const source = { width: 1600, height: 800 }
  const target = { width: 1000, height: 1000 }
  expect(coverCrop(source, target, 0, 0.5)).toEqual({ x: 0, y: 0, width: 800, height: 800 })
  expect(coverCrop(source, target, 1, 0.5)).toEqual({ x: 800, y: 0, width: 800, height: 800 })
})

it('keeps the logo aspect ratio and clips its position to the output bounds', () => {
  const logo = coverLogoRect({ width: 800, height: 400 }, { width: 40, height: 80 }, 1, 2, 1)
  expect(logo).toEqual({ width: 200, height: 400, x: 600, y: 0 })
})

it('reads custom platform sizes and ignores malformed dimensions', () => {
  const valid = { id: 'p1', name: 'Platform A', width: 832, height: 1216 }
  const grouped = { ...valid, id: 'p2', platform: 'Eden' }
  const malformed = { ...valid, id: 'p3', height: 32768 }
  expect(readCoverSizes(JSON.stringify([valid, grouped, malformed]))).toEqual([valid, grouped])
  expect(validCoverSize(63, 1024)).toBe(false)
  expect(validCoverSize(4096, 4096)).toBe(true)
})
