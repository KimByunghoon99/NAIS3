import { describe, expect, it } from 'vitest'
import { createPresetStore, CUSTOM_PRESET_KEY } from '../src/shared/custom/preset-store'

function setup() {
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) }
  }
  return { data, storage, store: createPresetStore(storage) }
}
const preset = { id: 'a', name: '풍경', prompt: '1.2::landscape::', negativePrompt: '' }

describe('custom preset persistence', () => {
  it('persists edits across store instances', () => {
    const { store, storage } = setup()
    store.add(preset)
    const reopened = createPresetStore(storage)
    expect(reopened.load().presets).toEqual([preset])
    reopened.replace('a', { ...preset, name: '새 이름' })
    expect(store.load().presets[0].name).toBe('새 이름')
    reopened.remove('a')
    expect(store.load().presets).toEqual([])
  })
  it('does not overwrite on duplicate or invalid import', () => {
    const { store } = setup()
    store.add(preset)
    const before = store.exportJson()
    expect(() => store.add(preset)).toThrow()
    expect(() => store.importJson('{"version":2}')).toThrow()
    expect(store.exportJson()).toBe(before)
    expect(store.importJson(before).skippedIds).toEqual(['a'])
  })
  it('preserves corrupted storage for manual recovery', () => {
    const { store, data } = setup()
    data.set(CUSTOM_PRESET_KEY, 'broken')
    expect(() => store.add(preset)).toThrow()
    expect(data.get(CUSTOM_PRESET_KEY)).toBe('broken')
  })
})
