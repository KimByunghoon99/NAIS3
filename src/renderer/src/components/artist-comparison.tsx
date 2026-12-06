import { Columns2 } from 'lucide-react'
import { useState } from 'react'
import { MAX_COMPARISON_PROFILES } from '@shared/artist-comparison'
import { searchModelLabel } from '@shared/search-query'
import type { GenerationRequest } from '@shared/types'
import { imageUrl } from '../lib/constants'
import { useT } from '../lib/i18n'
import { createArtistComparisonRequests } from '../stores/artist-comparison'
import { enabledCharacters } from '../stores/characters-store'
import { randomSeed, useGenerationStore } from '../stores/generation-store'
import { usePromptPresetsStore } from '../stores/prompt-presets-store'
import { useScenesStore } from '../stores/scenes-store'
import { useLayoutStore } from '../stores/layout-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'

type Run = { seed: number; variants: { id: string; name: string; model: string }[] }

export function ArtistComparison(): React.JSX.Element {
  const t = useT()
  const presets = usePromptPresetsStore((state) => state.presets)
  const queue = useGenerationStore((state) => state.queue)
  const hasSource = useGenerationStore((state) => state.source !== null)
  const [selected, setSelected] = useState<number[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const profiles = presets.filter((preset) => preset.params?.artistProfile)
  const picked = selected.flatMap((id) => profiles.filter((profile) => profile.id === id))
  const active = run?.variants.some((item) =>
    queue?.items.some(
      (job) => job.id === item.id && (job.state === 'pending' || job.state === 'generating')
    )
  )

  const submit = async (): Promise<void> => {
    setSubmitting(true)
    try {
      const generation = useGenerationStore.getState()
      const scenes = useScenesStore.getState()
      const scene =
        useLayoutStore.getState().centerMode === 'scene'
          ? scenes.scenes.find((item) => item.id === scenes.selectedId)
          : undefined
      const base: GenerationRequest = {
        ...generation.request,
        promptParts: generation.promptSplitEnabled ? generation.request.promptParts : undefined,
        characterPrompts: enabledCharacters().map(({ prompt, negativePrompt, center }) => ({
          prompt,
          negativePrompt,
          center,
          enabled: true
        }))
      }
      const seed = generation.seedLocked && base.seed >= 0 ? base.seed : randomSeed()
      const requests = createArtistComparisonRequests(picked, base, seed, scene)
      const result = await window.nais.invoke('queue:enqueueComparison', { requests })
      if (result.blocked) {
        toast(result.blocked, 'error')
        return
      }
      setRun({
        seed,
        variants: result.ids.map((id, index) => ({
          id,
          name: picked[index].name,
          model: requests[index].model
        }))
      })
    } catch {
      toast(t('ui.artistComparisonFailed'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('ui.artistComparison')}
          title={t('ui.artistComparison')}
          className="grid size-8 shrink-0 place-items-center rounded-md border border-line text-muted hover:bg-surface-2"
        >
          <Columns2 size={15} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="w-[min(92vw,900px)] max-w-none max-h-[90vh] overflow-auto">
        <DialogTitle>{t('ui.artistComparison')}</DialogTitle>
        {hasSource && (
          <p className="text-[12px] text-muted">{t('ui.artistComparisonNeedsTextGeneration')}</p>
        )}
        {profiles.length < 2 && (
          <p className="text-[12px] text-muted">{t('ui.artistComparisonNeedsProfiles')}</p>
        )}
        <div className="max-h-44 space-y-1.5 overflow-auto">
          {profiles.map((profile) => (
            <label key={profile.id} className="flex items-center gap-1.5 text-[12px]">
              <input
                type="checkbox"
                checked={selected.includes(profile.id)}
                disabled={
                  !selected.includes(profile.id) && picked.length >= MAX_COMPARISON_PROFILES
                }
                onChange={(event) => {
                  const checked = event.target.checked
                  setSelected((current) =>
                    checked ? [...current, profile.id] : current.filter((id) => id !== profile.id)
                  )
                }}
              />
              {profile.name}
              {profile.params?.model && (
                <span className="text-muted">{searchModelLabel(profile.params.model)}</span>
              )}
            </label>
          ))}
        </div>
        <Button
          type="button"
          disabled={hasSource || picked.length < 2 || submitting || active}
          onClick={() => void submit()}
        >
          {t('ui.artistComparisonGenerateValue', picked.length)}
        </Button>
        {run && (
          <>
            <p className="text-[12px] text-muted">{t('ui.artistComparisonSeedValue', run.seed)}</p>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {run.variants.map((variant) => {
                const item = queue?.items.find((job) => job.id === variant.id)
                return (
                  <figure
                    key={variant.id}
                    className="min-w-0 rounded border border-line bg-surface-2 p-2"
                  >
                    <figcaption className="mb-1 truncate text-[12px]" title={variant.name}>
                      {variant.name}
                    </figcaption>
                    {item?.filePath ? (
                      <img
                        src={imageUrl(item.filePath)}
                        alt={variant.name}
                        className="w-full rounded object-contain"
                      />
                    ) : (
                      <p className="py-4 text-[11px] text-muted">
                        {item?.state === 'failed' || item?.state === 'cancelled'
                          ? item.error || t('ui.artistComparisonFailed')
                          : t('ui.artistComparisonWaiting')}
                      </p>
                    )}
                    <div className="mt-1 text-[11px] text-muted">
                      {searchModelLabel(variant.model)}
                    </div>
                  </figure>
                )
              })}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
