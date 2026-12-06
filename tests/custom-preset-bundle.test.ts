import { describe, expect, it } from 'vitest'
import {
  mergePresetBundles,
  parsePresetBundle,
  parsePresetBundleJson,
  selectNewPresetTexts,
  serializePresetTexts
} from '../src/shared/custom/preset-bundle'

const preset = { id: 'a', name: 'Landscape', prompt: 'mountains', negativePrompt: '' }

describe('custom preset bundles', () => {
  it('round trips Unicode and preserves prompt syntax', () => {
    const bundle = {
      version: 1,
      presets: [{ ...preset, name: '풍경', prompt: '1.2::mountains::' }]
    }
    expect(parsePresetBundle(JSON.parse(JSON.stringify(bundle)))).toEqual(bundle)
  })
  it('round trips exported prompt texts through UTF-8 BOM and preserves the original text', () => {
    const saved = {
      ...preset,
      id: 4,
      name: '풍경',
      prompt: '1.2::mountains::',
      negativePrompt: 'blur'
    }
    const raw = '\uFEFF' + serializePresetTexts([saved])
    expect(parsePresetBundleJson(raw)).toEqual({ version: 1, presets: [{ ...saved, id: '4' }] })
  })

  it('skips exact text duplicates and keeps distinct presets with overlapping local IDs', () => {
    const bundle = parsePresetBundle({
      version: 1,
      presets: [
        { ...preset, id: '1', prompt: 'forest' },
        { ...preset, id: '2' },
        { ...preset, id: '3', prompt: 'forest' }
      ]
    })
    const existing = [{ ...preset, id: 1 }]
    expect(selectNewPresetTexts(existing, bundle)).toEqual([
      { name: preset.name, prompt: 'forest', negativePrompt: '' }
    ])
    expect(existing).toEqual([{ ...preset, id: 1 }])
  })

  it('rejects unsupported versions and malformed records', () => {
    expect(() => parsePresetBundle({ version: 2, presets: [] })).toThrow()
    expect(() => parsePresetBundle({ version: 1, presets: [null] })).toThrow()
    expect(() => parsePresetBundle({ version: 1, presets: [{ ...preset, id: '' }] })).toThrow()
    expect(() => parsePresetBundle({ version: 1, presets: [preset, preset] })).toThrow()
  })
  it('discards unknown fields', () => {
    expect(
      parsePresetBundle({ version: 1, presets: [{ ...preset, extra: true }] }).presets
    ).toEqual([preset])
  })
  it('keeps existing presets on collisions without mutating inputs', () => {
    const existing = parsePresetBundle({ version: 1, presets: [preset] })
    const incoming = parsePresetBundle({
      version: 1,
      presets: [
        { ...preset, name: 'Other' },
        { ...preset, id: 'b' }
      ]
    })
    expect(mergePresetBundles(existing, incoming)).toEqual({
      bundle: { version: 1, presets: [preset, { ...preset, id: 'b' }] },
      skippedIds: ['a']
    })
    expect(existing.presets).toEqual([preset])
    expect(incoming.presets[0].name).toBe('Other')
  })
})
