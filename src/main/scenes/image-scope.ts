import type { SceneImageOwner } from '../../shared/types'

/** Scope scene queries by the saved card ID; recognize older images only by an exact, unique match. */
export function sceneImageFilter(owner?: SceneImageOwner): {
  clause: string
  args: (number | string)[]
} {
  if (!owner) return { clause: '', args: [] }
  if (!Number.isSafeInteger(owner.id) || owner.id <= 0) throw new Error('Invalid scene image owner')
  const payload = "(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END)"
  const id = `json_extract(${payload}, '$.nais3.sceneOwnerId')`
  const legacyName = `json_extract(${payload}, '$.nais3.characterNames[0]')`
  const legacyPrompt = `json_extract(${payload}, '$.parameters.v4_prompt.caption.char_captions[0].char_caption')`
  return {
    clause: ` AND (${id} = ? OR (${id} IS NULL AND (COALESCE(${legacyName}, '') = NULLIF(?, '') OR
      (${legacyName} IS NULL AND trim(COALESCE(${legacyPrompt}, '')) = NULLIF(?, '')))))`,
    args: [owner.id, owner.legacyName ?? '', owner.legacyPrompt ?? '']
  }
}
