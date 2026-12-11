import { useEffect, useState } from 'react'
import { automaticScene, SCENE_OUTFIT_MODES, type SceneOutfitMode } from '@shared/character-outfits'
import { useT } from '../lib/i18n'
import { loadOutfits, saveOutfits } from '../stores/outfits-store'
import { useCharactersStore } from '../stores/characters-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

export function SceneOutfitModeDialog({
  sceneIds,
  kind = 'outfit',
  onClose
}: {
  sceneIds: number[]
  kind?: 'outfit' | 'character'
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const characters = useCharactersStore((state) => state.items)
  const [extra, setExtra] = useState('')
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
        const extras = new Set(sceneIds.map((id) => bundle.scenes[id]?.extraCharacterId ?? 0))
        setExtra(extras.size === 1 ? String([...extras][0]) : '')
        setReady(true)
      })
      .catch(() => {
        if (current) toast(t('ui.outfitError'), 'error')
      })
    return () => {
      current = false
    }
  }, [sceneIds, t])

  const canApply =
    kind === 'outfit' ? !!mode : extra === '0' || characters.some(({ id }) => String(id) === extra)
  async function apply(): Promise<void> {
    if (!canApply || !sceneIds.length) return
    setSaving(true)
    try {
      const bundle = await loadOutfits()
      const scenes = { ...bundle.scenes }
      for (const id of sceneIds) {
        const settings = { ...(scenes[id] ?? automaticScene) }
        if (kind === 'outfit' && mode) settings.outfitMode = mode
        else if (extra === '0') delete settings.extraCharacterId
        else settings.extraCharacterId = Number(extra)
        scenes[id] = settings
      }
      await saveOutfits({ ...bundle, scenes })
      toast(
        t(
          kind === 'outfit' ? 'ui.outfitBulkSaved' : 'ui.sceneExtraCharacterSaved',
          sceneIds.length
        ),
        'success'
      )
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
        <DialogTitle>
          {t(kind === 'outfit' ? 'ui.outfitBulk' : 'ui.sceneExtraCharacterBulk')}
        </DialogTitle>
        <DialogDescription>
          {t(
            kind === 'outfit' ? 'ui.outfitBulkHelp' : 'ui.sceneExtraCharacterHelp',
            sceneIds.length
          )}
        </DialogDescription>
        <fieldset disabled={!ready || saving} className="my-3 space-y-1">
          {kind === 'character' ? (
            <label className="grid gap-1">
              {t('ui.sceneExtraCharacter')}
              <select
                className="rounded border border-line bg-paper p-2 text-ink"
                value={extra}
                onChange={(event) => setExtra(event.target.value)}
              >
                <option value="" disabled>
                  {t('ui.sceneExtraCharacterChoose')}
                </option>
                <option value="0">{t('ui.sceneExtraCharacterNone')}</option>
                {characters.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.name || t('ui.unnamed')}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            SCENE_OUTFIT_MODES.map((value) => (
              <label key={value} className="flex items-center gap-2 rounded border border-line p-2">
                <input
                  type="radio"
                  name="scene-outfit-mode"
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                <span className="font-medium">{t(`ui.outfitMode.${value}`)}</span>
                <span className="ml-auto text-xs text-muted">
                  {t(`ui.outfitModeHelp.${value}`)}
                </span>
              </label>
            ))
          )}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button disabled={!ready || !canApply || saving} onClick={() => void apply()}>
            {t('ui.apply')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
