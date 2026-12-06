import { describe, expect, it } from 'vitest'
import { inferRegionPreference, readRegionExamples, rememberRegionExample } from '../src/shared/region-preferences'

function vector(x: number, y: number): number[] {
  return [x, y, ...Array<number>(254).fill(0)]
}

describe('local mask preference examples', () => {
  it('requires two examples per choice and abstains for ambiguous regions', () => {
    const examples = readRegionExamples([
      { label: 'cover', features: vector(1, 0) },
      { label: 'cover', features: vector(1, 0.1) },
      { label: 'keep', features: vector(0, 1) },
      { label: 'keep', features: vector(0.1, 1) }
    ])
    expect(inferRegionPreference(vector(1, 0), examples.slice(0, 3))).toBeNull()
    expect(inferRegionPreference(vector(1, 1), examples)).toBeNull()
    expect(inferRegionPreference(vector(1, 0), examples)).toBe('cover')
    expect(inferRegionPreference(vector(0, 1), examples)).toBe('keep')
  })

  it('replaces a duplicate example with the latest label', () => {
    const features = vector(1, 0)
    expect(rememberRegionExample([{ label: 'cover', features }], { label: 'keep', features }))
      .toEqual([{ label: 'keep', features }])
    expect(readRegionExamples([{ label: 'keep', features: [0, Infinity] }])).toEqual([])
  })
})
