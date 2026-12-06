import { Shield } from 'lucide-react'
import {
  getCommonNegativePrompt,
  readCommonNegatives,
  type CommonNegatives
} from '@shared/common-negatives'
import { isMediumEffortModel } from '@shared/nai-models'
import { useT } from '../lib/i18n'
import { useGenerationStore } from '../stores/generation-store'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

export function CommonNegativeTools(): React.JSX.Element {
  const t = useT()
  const config = useGenerationStore((state) => state.request.commonNegatives)
  const model = useGenerationStore((state) => state.request.model)
  const hydrated = useGenerationStore((state) => state.hydrated)
  const values = readCommonNegatives(config)
  const update = (patch: Partial<CommonNegatives>): void => {
    const generation = useGenerationStore.getState()
    generation.patchRequest({
      commonNegatives: { ...readCommonNegatives(generation.request.commonNegatives), ...patch }
    })
  }
  const preview = getCommonNegativePrompt(config)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={t('ui.commonNegativeTitle')}
          aria-label={t('ui.commonNegativeTitle')}
          className="relative rounded p-1 text-muted hover:bg-surface-2 hover:text-ink"
        >
          <Shield size={14} aria-hidden />
          {values.enabled && (
            <span className="absolute right-0 top-0 size-1.5 rounded-full bg-accent" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2 p-3 text-[12px]">
        <h3 className="font-semibold">{t('ui.commonNegativeTitle')}</h3>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={values.enabled}
            disabled={!hydrated}
            onChange={(event) => update({ enabled: event.target.checked })}
          />
          {t('ui.commonNegativeEnable')}
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={values.avoidYouth}
            disabled={!hydrated}
            onChange={(event) => update({ avoidYouth: event.target.checked })}
          />
          {t('ui.commonNegativeAvoidYouth')}
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={values.avoidPubicHair}
            disabled={!hydrated}
            onChange={(event) => update({ avoidPubicHair: event.target.checked })}
          />
          {t('ui.commonNegativeAvoidPubicHair')}
        </label>
        <label className="block space-y-1">
          <span>{t('ui.commonNegativeCustom')}</span>
          <textarea
            value={values.extra}
            disabled={!hydrated}
            rows={3}
            onChange={(event) => update({ extra: event.target.value })}
            className="w-full resize-y rounded border border-line bg-surface-2 px-2 py-1"
          />
        </label>
        {isMediumEffortModel(model) ? (
          <p className="text-muted">{t('ui.negativeUnusedAtMediumEffort')}</p>
        ) : (
          preview && (
            <p className="break-words text-muted">{t('ui.commonNegativePreviewValue', preview)}</p>
          )
        )}
      </PopoverContent>
    </Popover>
  )
}
