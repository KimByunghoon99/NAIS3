import {
  emptyOutfits,
  OUTFITS_SETTING,
  parseOutfitBundle,
  type OutfitBundle
} from '@shared/character-outfits'

export async function loadOutfits(): Promise<OutfitBundle> {
  const { value } = await window.nais.invoke('settings:get', { key: OUTFITS_SETTING })
  return value ? parseOutfitBundle(JSON.parse(value)) : emptyOutfits()
}

export async function saveOutfits(bundle: OutfitBundle): Promise<void> {
  await window.nais.invoke('settings:set', {
    key: OUTFITS_SETTING,
    value: JSON.stringify(parseOutfitBundle(bundle))
  })
}
