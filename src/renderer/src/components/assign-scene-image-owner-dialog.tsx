import { useState } from 'react'
import type { SceneImageOwnerTargets } from '@shared/types'
import { useT } from '../lib/i18n'
import { useCharactersStore } from '../stores/characters-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

export function AssignSceneImageOwnerDialog({
  targets,
  onClose,
  onAssigned
}: {
  targets: SceneImageOwnerTargets
  onClose: () => void
  onAssigned: () => void
}): React.JSX.Element {
  const t = useT()
  const characters = useCharactersStore((state) => state.items)
  const [characterId, setCharacterId] = useState<number>()
  const [saving, setSaving] = useState(false)
  const count = 'imageIds' in targets ? targets.imageIds.length : targets.covers.length

  async function apply(): Promise<void> {
    if (!characterId || saving) return
    setSaving(true)
    try {
      const { assigned } = await window.nais.invoke('scenes:assignImageOwner', {
        targets,
        characterId
      })
      toast(t('ui.sceneOwnerAssignmentSaved', assigned), assigned ? 'success' : 'info')
      onAssigned()
      onClose()
    } catch {
      toast(t('ui.sceneOwnerAssignmentFailed'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose()
      }}
    >
      <DialogContent className="max-w-md p-4">
        <DialogTitle>{t('ui.sceneAssignImageOwner')}</DialogTitle>
        <DialogDescription>{t('ui.sceneAssignOwnerHelp', count)}</DialogDescription>
        <label className="mt-3 grid gap-1 text-sm">
          {t('ui.character')}
          <select
            className="rounded border border-line bg-paper p-2"
            value={characterId ?? ''}
            disabled={saving}
            onChange={(event) => setCharacterId(Number(event.target.value))}
          >
            <option value="" disabled>
              {t('ui.sceneExtraCharacterChoose')}
            </option>
            {characters.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name || t('ui.unnamed')}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button disabled={!characterId || !count || saving} onClick={() => void apply()}>
            {t('ui.apply')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
