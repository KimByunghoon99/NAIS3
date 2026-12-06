import { expect, it } from 'vitest'
import {
  clearAlphaMetadata,
  matchingProductionCode,
  normalizeOutfitCode,
  numberProductionExports,
  parseProductionRules
} from '../src/shared/production-export'

it('starts numbering independently for each outfit and preserves reserved scene codes', () => {
  expect(normalizeOutfitCode(' n2 ')).toBe('n2')
  expect(normalizeOutfitCode('../n2')).toBeNull()
  expect(normalizeOutfitCode('NUL')).toBeNull()
  expect(numberProductionExports([undefined, '402'], 'sequence', 1)).toEqual(['1', '2'])
  expect(numberProductionExports(['54', '54', '54_2', '01A', null], 'scene', 1)).toEqual([
    '54',
    '54_3',
    '54_2',
    '01A',
    null
  ])
})

it('resolves existing text rules by exact label without guessing conflicting metadata', () => {
  const rules = parseProductionRules('\ufeff# version 1\r\n1_무표정=1\r\n2_미소=02A\n')
  expect(matchingProductionCode(rules, '2_미소.webp')).toBe('02A')
  expect(matchingProductionCode(rules, 'render.png', 'high quality, 1_무표정')).toBe('1')
  expect(matchingProductionCode(rules, 'render.png', '1_무표정, 2_미소')).toBeNull()
  expect(() => parseProductionRules('label=1\nlabel=2')).toThrow()
})

it('removes bits carried in 254/255 alpha values while preserving colors and transparency', () => {
  const values = [254, 255, 0, 1, 127, 128, 192]
  const pixels = new Uint8Array(values.flatMap((alpha) => [2, 3, 4, alpha]))
  clearAlphaMetadata(pixels)
  expect(Array.from(pixels)).toEqual(
    [255, 255, 0, 0, 126, 129, 193].flatMap((alpha) => [2, 3, 4, alpha])
  )
})
