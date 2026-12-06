import { useState } from 'react'
import { DEFAULT_ASSET_TARGET } from '@shared/scene-assets'
import { isSceneIncomplete } from '@shared/scene-progress'
import type { Scene } from '@shared/types'
import type { MessageId } from '@shared/i18n'
import { useT } from '../lib/i18n'
import { cn } from '../lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

const FILTER_LABELS = {
  all: 'ui.sceneAssetsAll',
  incomplete: 'ui.sceneAssetsIncomplete',
  done: 'ui.sceneAssetsDone'
} as const satisfies Record<string, MessageId>

type Filter = keyof typeof FILTER_LABELS

export function SceneAssetOverview({
  scenes,
  onOpenScene
}: {
  scenes: readonly Scene[]
  onOpenScene: (id: number) => void
}): React.JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const visible = scenes.filter((scene) => {
    if (filter === 'all') return true
    return isSceneIncomplete(scene, 'belowTarget') === (filter === 'incomplete')
  })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="shrink-0 rounded border border-line px-2 py-1 hover:bg-surface-2"
        >
          {t('ui.sceneAssetOverview')}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(500px,calc(100vw-3rem))] space-y-2 p-3 text-[12px]"
      >
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('ui.sceneAssetOverview')}>
          {(Object.keys(FILTER_LABELS) as Filter[]).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              className={cn(
                'rounded border border-line px-2 py-1',
                filter === option ? 'bg-accent text-on-accent' : 'hover:bg-surface-2'
              )}
              onClick={() => setFilter(option)}
            >
              {t(FILTER_LABELS[option])}
            </button>
          ))}
        </div>
        {visible.length > 0 ? (
          <div className="max-h-72 overflow-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-surface text-muted">
                <tr>
                  <th scope="col" className="p-1">
                    {t('ui.sceneAssetCode')}
                  </th>
                  <th scope="col" className="p-1">
                    {t('ui.scene')}
                  </th>
                  <th scope="col" className="p-1">
                    {t('ui.generatedImages')}
                  </th>
                  <th scope="col" className="p-1">
                    {t('ui.sceneAssetsPicked')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((scene) => (
                  <tr key={scene.id} className="border-t border-line">
                    <td className="p-1 font-mono">{scene.assetCode ?? '—'}</td>
                    <td className="p-1">
                      <button
                        type="button"
                        className="text-left hover:underline"
                        onClick={() => {
                          setOpen(false)
                          onOpenScene(scene.id)
                        }}
                      >
                        {scene.name}
                      </button>
                    </td>
                    <td className="p-1 tabular-nums">{scene.imageCount}</td>
                    <td className="p-1 tabular-nums">
                      {scene.favoriteCount ?? (scene.hasFavorite ? 1 : 0)}/
                      {scene.assetTarget ?? DEFAULT_ASSET_TARGET}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted">{t('ui.sceneAssetsEmptyFilter')}</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
