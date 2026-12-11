import { useEffect, useState } from 'react'
import {
  automaticScene,
  COMMON_LOCATION_TAGS,
  SCENE_OUTFIT_MODES,
  type SceneOutfitMode
} from '@shared/character-outfits'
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
  kind?: 'outfit' | 'character' | 'location'
  onClose: () => void
}): React.JSX.Element {
  const t = useT()
  const characters = useCharactersStore((state) => state.items)
  const [location, setLocation] = useState('')
  const [locationRemove, setLocationRemove] = useState('')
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
        const locations = new Set(
          sceneIds.map((id) => JSON.stringify(bundle.scenes[id]?.location ?? null))
        )
        if (locations.size === 1) {
          const existing = bundle.scenes[sceneIds[0]]?.location
          setLocation(existing?.prompt ?? '')
          setLocationRemove(existing?.remove.join(', ') ?? '')
        }
        setReady(true)
      })
      .catch(() => {
        if (current) toast(t('ui.outfitError'), 'error')
      })
    return () => {
      current = false
    }
  }, [sceneIds, t])

  const title = {
    outfit: 'ui.outfitBulk',
    character: 'ui.sceneExtraCharacterBulk',
    location: 'ui.sceneLocationBulk'
  } as const
  const help = {
    outfit: 'ui.outfitBulkHelp',
    character: 'ui.sceneExtraCharacterHelp',
    location: 'ui.sceneLocationHelp'
  } as const
  const saved = {
    outfit: 'ui.outfitBulkSaved',
    character: 'ui.sceneExtraCharacterSaved',
    location: 'ui.sceneLocationSaved'
  } as const
  const canApply =
    kind === 'outfit'
      ? !!mode
      : kind === 'location'
        ? !!location.trim()
        : extra === '0' || characters.some(({ id }) => String(id) === extra)
  async function apply(clearLocation = false): Promise<void> {
    if ((!canApply && !clearLocation) || !sceneIds.length) return
    setSaving(true)
    try {
      const bundle = await loadOutfits()
      const scenes = { ...bundle.scenes }
      for (const id of sceneIds) {
        const settings = { ...(scenes[id] ?? automaticScene) }
        if (kind === 'outfit' && mode) settings.outfitMode = mode
        if (kind === 'character') {
          if (extra === '0') delete settings.extraCharacterId
          else settings.extraCharacterId = Number(extra)
        }
        if (kind === 'location') {
          if (clearLocation) delete settings.location
          else
            settings.location = {
              prompt: location.trim(),
              remove: [
                ...new Set(
                  locationRemove
                    .split(',')
                    .map((tag) => tag.trim())
                    .filter(Boolean)
                )
              ]
            }
        }
        scenes[id] = settings
      }
      await saveOutfits({ ...bundle, scenes })
      toast(t(saved[kind], sceneIds.length), 'success')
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
        <DialogTitle>{t(title[kind])}</DialogTitle>
        <DialogDescription>{t(help[kind], sceneIds.length)}</DialogDescription>
        <fieldset disabled={!ready || saving} className="my-3 space-y-1">
          {kind === 'location' ? (
            <>
              <label className="grid gap-1">
                {t('ui.sceneLocationPrompt')}
                <input
                  className="rounded border border-line bg-paper p-2 text-ink"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="bathroom"
                />
              </label>
              <label className="grid gap-1">
                {t('ui.sceneLocationRemove')}
                <input
                  className="rounded border border-line bg-paper p-2 text-ink"
                  value={locationRemove}
                  onChange={(event) => setLocationRemove(event.target.value)}
                />
              </label>
              <details className="text-xs text-muted">
                <summary>{t('ui.sceneLocationDefaultTags')}</summary>
                {COMMON_LOCATION_TAGS.join(', ')}
              </details>
            </>
          ) : kind === 'character' ? (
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
          {kind === 'location' && (
            <Button variant="ghost" disabled={!ready || saving} onClick={() => void apply(true)}>
              {t('ui.sceneLocationReset')}
            </Button>
          )}
          <Button disabled={!ready || !canApply || saving} onClick={() => void apply()}>
            {t('ui.apply')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
