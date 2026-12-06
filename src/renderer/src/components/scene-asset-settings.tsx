import { Hash } from 'lucide-react'
import { useState } from 'react'
import {
  DEFAULT_ASSET_TARGET,
  MAX_ASSET_TARGET,
  normalizeAssetCode,
  readAssetTarget,
  sceneNameAssetCode
} from '@shared/scene-assets'
import type { Scene } from '@shared/types'
import { useT } from '../lib/i18n'
import { useScenesStore } from '../stores/scenes-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

export function SceneAssetSettings({ scene }: { scene: Scene }): React.JSX.Element {
  const t = useT()
  const update = useScenesStore((state) => state.update)
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [target, setTarget] = useState('')
  const [saving, setSaving] = useState(false)
  const validCode = !code.trim() || normalizeAssetCode(code) !== null
  const validTarget = readAssetTarget(Number(target))

  const save = async (): Promise<void> => {
    if (!validCode || !validTarget) return
    setSaving(true)
    try {
      await update(scene.id, { assetCode: normalizeAssetCode(code), assetTarget: validTarget })
      setOpen(false)
    } catch {
      toast(t('ui.sceneAssetSaveFailed'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setCode(scene.assetCode ?? sceneNameAssetCode(scene.name) ?? '')
          setTarget(String(scene.assetTarget ?? DEFAULT_ASSET_TARGET))
        }
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={t('ui.sceneAssetSettings')}>
          <Hash size={14} aria-hidden /> {scene.assetCode ?? t('ui.sceneAssetSettings')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-2 p-3 text-[12px]">
        <label className="block space-y-1">
          <span>{t('ui.sceneAssetCode')}</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={!validCode}
            placeholder="01A"
            maxLength={24}
            className="w-full rounded border border-line bg-surface-2 px-2 py-1"
          />
        </label>
        <label className="block space-y-1">
          <span>{t('ui.sceneAssetTarget')}</span>
          <input
            type="number"
            min={1}
            max={MAX_ASSET_TARGET}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="w-full rounded border border-line bg-surface-2 px-2 py-1"
          />
        </label>
        <p className="text-muted">
          {t(
            'ui.sceneAssetProgressValue',
            scene.favoriteCount ?? (scene.hasFavorite ? 1 : 0),
            scene.assetTarget ?? DEFAULT_ASSET_TARGET
          )}
        </p>
        <Button
          type="button"
          size="sm"
          disabled={saving || !validCode || !validTarget}
          onClick={() => void save()}
        >
          {t('ui.saveChanges')}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
