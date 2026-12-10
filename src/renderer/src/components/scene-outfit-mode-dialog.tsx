import { useEffect, useState } from 'react'
import { automaticScene, SCENE_OUTFIT_MODES, type SceneOutfitMode } from '@shared/character-outfits'
import { useT } from '../lib/i18n'
import { loadOutfits, saveOutfits } from '../stores/outfits-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

export function SceneOutfitModeDialog({
  sceneIds,
  onClose
}: {
  sceneIds: number[]
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const [mode, setMode] = useState<SceneOutfitMode | ''>('')
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let current = true
    void loadOutfits()
      .then((bundle) => {
        if (!current) return
        const modes = new Set(sceneIds.map((id) => bundle.scenes[id]?.outfitMode ?? 'auto'))
        setMode(modes.size === 1 ? [...modes][0] : '')
        setReady(true)
      })
      .catch(() => {
        if (current) toast(t('ui.outfitError'), 'error')
      })
    return () => {
      current = false
    }
  }, [sceneIds, t])

  async function apply(): Promise<void> {
    if (!mode || !sceneIds.length) return
    setSaving(true)
    try {
      const bundle = await loadOutfits()
      const scenes = { ...bundle.scenes }
      for (const id of sceneIds)
        scenes[id] = { ...(scenes[id] ?? automaticScene), outfitMode: mode }
      await saveOutfits({ ...bundle, scenes })
      toast(t('ui.outfitBulkSaved', sceneIds.length), 'success')
      onClose()
    } catch {
      toast(t('ui.outfitError'), 'error')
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
        <DialogTitle>{t('ui.outfitBulk')}</DialogTitle>
        <DialogDescription>{t('ui.outfitBulkHelp', sceneIds.length)}</DialogDescription>
        <fieldset disabled={!ready || saving} className="my-3 space-y-1">
          {SCENE_OUTFIT_MODES.map((value) => (
            <label key={value} className="flex items-center gap-2 rounded border border-line p-2">
              <input
                type="radio"
                name="scene-outfit-mode"
                checked={mode === value}
                onChange={() => setMode(value)}
              />
              <span className="font-medium">{t(`ui.outfitMode.${value}`)}</span>
              <span className="ml-auto text-xs text-muted">{t(`ui.outfitModeHelp.${value}`)}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button disabled={!ready || !mode || saving} onClick={() => void apply()}>
            {t('ui.apply')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
