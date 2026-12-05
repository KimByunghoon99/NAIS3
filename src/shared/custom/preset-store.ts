import { parsePresetBundle, mergePresetBundles, type CustomPresetBundle, type CustomPromptPreset } from './preset-bundle'

/** Storage adapter supplied by the caller; no dependency on Electron or browser globals. */
export interface PresetStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const CUSTOM_PRESET_KEY = 'nais3.custom.presets.v1'

export function createPresetStore(storage: PresetStorage) {
  function load(): CustomPresetBundle {
    const raw = storage.getItem(CUSTOM_PRESET_KEY)
    return raw === null ? { version: 1, presets: [] } : parsePresetBundle(JSON.parse(raw))
  }

  function save(bundle: CustomPresetBundle): CustomPresetBundle {
    const validated = parsePresetBundle(bundle)
    storage.setItem(CUSTOM_PRESET_KEY, JSON.stringify(validated))
    return validated
  }

  return {
    load,
    add(preset: CustomPromptPreset): CustomPresetBundle {
      const current = load()
      return save({ version: 1, presets: [...current.presets, preset] })
    },
    replace(id: string, preset: CustomPromptPreset): CustomPresetBundle {
      const current = load()
      if (preset.id !== id || !current.presets.some((entry) => entry.id === id)) {
        throw new Error('Preset ID mismatch or missing preset')
      }
      return save({ version: 1, presets: current.presets.map((entry) => entry.id === id ? preset : entry) })
    },
    remove(id: string): CustomPresetBundle {
      const current = load()
      if (!current.presets.some((entry) => entry.id === id)) return current
      return save({ version: 1, presets: current.presets.filter((entry) => entry.id !== id) })
    },
    importJson(raw: string) {
      const incoming = parsePresetBundle(JSON.parse(raw))
      const result = mergePresetBundles(load(), incoming)
      save(result.bundle)
      return result
    },
    exportJson(): string {
      return JSON.stringify(load(), null, 2)
    }
  }
}
