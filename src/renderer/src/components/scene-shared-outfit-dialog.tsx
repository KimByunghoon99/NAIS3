import { useEffect, useState } from 'react'
import {
  automaticScene,
  emptyOutfitTags,
  SLOT_DEFAULTS,
  type OutfitPreset
} from '@shared/character-outfits'
import { t as translate, useT } from '../lib/i18n'
import { loadOutfits, saveOutfits } from '../stores/outfits-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

const field = 'min-w-0 rounded border border-line bg-paper p-2 text-ink'

export function SceneSharedOutfitDialog({
  sceneIds,
  onClose
}: {
  sceneIds: number[]
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const [presets, setPresets] = useState<OutfitPreset[]>([])
  const [selection, setSelection] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<OutfitPreset>()
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let current = true
    void loadOutfits()
      .then((bundle) => {
        if (!current) return
        const available = bundle.sharedOutfits ?? []
        const choices = new Set(
          sceneIds.map((id) => bundle.scenes[id]?.sharedOutfitId ?? '@personal')
        )
        const selected = choices.size === 1 ? [...choices][0] : ''
        setPresets(available)
        setSelection(selected)
        setDraft(available.find(({ id }) => id === selected))
        setReady(true)
      })
      .catch(() => {
        if (current) toast(translate('ui.outfitError'), 'error')
      })
    return () => {
      current = false
    }
  }, [sceneIds])

  const usable =
    !!draft?.name.trim() &&
    Object.values(draft.slots).some(({ positive, negative }) => positive.trim() || negative.trim())
  const canApply = selection === '@personal' || usable

  async function apply(): Promise<void> {
    if (!canApply || !sceneIds.length) return
    setSaving(true)
    try {
      const bundle = await loadOutfits()
      const scenes = { ...bundle.scenes }
      const sharedOutfits = [...(bundle.sharedOutfits ?? [])]
      if (draft) {
        const index = sharedOutfits.findIndex(({ id }) => id === draft.id)
        const entry = { ...draft, name: draft.name.trim() }
        if (index < 0) sharedOutfits.push(entry)
        else sharedOutfits[index] = entry
      }
      for (const id of sceneIds) {
        const scene = { ...(scenes[id] ?? automaticScene) }
        if (draft) scene.sharedOutfitId = draft.id
        else delete scene.sharedOutfitId
        scenes[id] = scene
      }
      await saveOutfits({ ...bundle, scenes, sharedOutfits })
      toast(t('ui.sceneSharedOutfitSaved', sceneIds.length), 'success')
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
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto p-4">
        <DialogTitle>{t('ui.sceneSharedOutfitBulk')}</DialogTitle>
        <DialogDescription>{t('ui.sceneSharedOutfitHelp', sceneIds.length)}</DialogDescription>
        <fieldset disabled={!ready || saving} className="my-3 space-y-3">
          <div className="flex items-end gap-2">
            <label className="grid flex-1 gap-1">
              {t('ui.outfitPreset')}
              <select
                className={field}
                value={selection}
                onChange={(event) => {
                  setEditing(false)
                  setSelection(event.target.value)
                  setDraft(presets.find(({ id }) => id === event.target.value))
                }}
              >
                <option value="" disabled>
                  {t('ui.sceneSharedOutfitChoose')}
                </option>
                <option value="@personal">{t('ui.sceneSharedOutfitPersonal')}</option>
                {presets.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
                {draft && !presets.some(({ id }) => id === draft.id) && (
                  <option value={draft.id}>{draft.name || t('ui.outfitPresetNew')}</option>
                )}
              </select>
            </label>
            <Button
              onClick={() => {
                const id = crypto.randomUUID()
                setEditing(true)
                setDraft({ id, name: '', slots: {} })
                setSelection(id)
              }}
            >
              {t('ui.outfitAddPreset')}
            </Button>
            {draft && !editing && (
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                {t('ui.edit')}
              </Button>
            )}
          </div>
          {draft && editing && (
            <>
              <label className="grid gap-1">
                {t('ui.outfitPresetName')}
                <input
                  className={field}
                  maxLength={120}
                  placeholder={t('ui.sceneSharedOutfitExample')}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </label>
              {presets.some(({ id }) => id === draft.id) && (
                <p className="text-xs text-muted">{t('ui.sceneSharedOutfitChanges')}</p>
              )}
              {SLOT_DEFAULTS.map(([slot]) => (
                <fieldset
                  key={slot}
                  className="grid gap-2 rounded border border-line p-2 sm:grid-cols-2"
                >
                  <legend className="px-1">{t(`ui.outfitSlot.${slot}`)}</legend>
                  {(['positive', 'negative'] as const).map((direction) => (
                    <label className="grid gap-1 text-sm" key={direction}>
                      {t(`ui.outfit.${direction}`)}
                      <textarea
                        className={field}
                        rows={1}
                        spellCheck={false}
                        value={draft.slots[slot]?.[direction] ?? ''}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            slots: {
                              ...draft.slots,
                              [slot]: {
                                ...(draft.slots[slot] ?? emptyOutfitTags),
                                [direction]: event.target.value
                              }
                            }
                          })
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </>
          )}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button disabled={!ready || saving || !canApply} onClick={() => void apply()}>
            {t('ui.apply')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
