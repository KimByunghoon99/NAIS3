import { OUTFITS_SETTING, pruneOutfitsJson } from '../../shared/character-outfits'
import { getSetting, setSetting } from './settings'

/** Run inside the same transaction that removes or replaces the referenced rows. */
export function pruneStoredOutfits(characterIds: number[], sceneIds: number[]): void {
  if (!characterIds.length && !sceneIds.length) return
  const current = getSetting(OUTFITS_SETTING)
  const next = pruneOutfitsJson(current, characterIds, sceneIds)
  if (next !== null && next !== current) setSetting(OUTFITS_SETTING, next)
}
