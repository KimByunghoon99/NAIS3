import { BarChart3 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ProductionGroup, ProductionStats } from '@shared/production-stats'
import { searchModelLabel } from '@shared/search-query'
import { useT } from '../lib/i18n'
import { useProjectsStore } from '../stores/projects-store'
import { useScenesStore } from '../stores/scenes-store'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'

function breakdownPercent(row: ProductionGroup): string {
  return new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(
    row.generated ? row.picked / row.generated : 0
  )
}

export function ProductionStatsDialog(): React.JSX.Element {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [stats, setStats] = useState<ProductionStats | null>(null)
  const [usage, setUsage] = useState<{ today: number; week: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const preset = useScenesStore((state) => state.activePresetId)
  const projects = useProjectsStore((state) => state.projects)
  const activeId = useProjectsStore((state) => state.activeId)
  const loaded = useProjectsStore((state) => state.loaded)
  const project = projects.find((item) => item.id === activeId)
  const linked = project?.workspace?.scenePresetIds
  const scope = linked?.length ? linked : null
  const scopeKey = (scope ?? [preset]).join(',')

  useEffect(() => {
    if (!open || loaded) return
    void useProjectsStore
      .getState()
      .load()
      .catch(() => setFailed(true))
  }, [open, loaded])

  useEffect(() => {
    if (!open || !loaded) return
    setStats(null)
    setUsage(null)
    setFailed(false)
    let live = true
    const scenePresetIds = scopeKey.split(',').filter(Boolean).map(Number)
    void window.nais
      .invoke('studio:productionStats', { scenePresetIds })
      .then((result) => {
        if (live) setStats(result)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    void window.nais
      .invoke('nai:anlasUsage', undefined)
      .then((result) => {
        if (live) setUsage(result)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [open, loaded, scopeKey])

  const table = (
    groups: ProductionGroup[],
    title: string,
    label: (value: string) => string
  ): React.JSX.Element => (
    <section className="space-y-1">
      <h3 className="font-semibold">{title}</h3>
      {groups.length > 0 ? (
        <div className="max-h-48 overflow-auto">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th scope="col" className="p-1">
                  {title}
                </th>
                <th scope="col" className="p-1">
                  {t('ui.studioStatsGenerated')}
                </th>
                <th scope="col" className="p-1">
                  {t('ui.studioStatsPicked')}
                </th>
                <th scope="col" className="p-1">
                  {t('ui.studioStatsPickRate')}
                </th>
              </tr>
            </thead>
            <tbody>
              {groups.map((row) => (
                <tr key={row.label} className="border-t border-line">
                  <th scope="row" className="p-1 text-left font-normal">
                    {label(row.label)}
                  </th>
                  <td className="p-1 tabular-nums">{row.generated}</td>
                  <td className="p-1 tabular-nums">{row.picked}</td>
                  <td className="p-1 tabular-nums">{breakdownPercent(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted">{t('ui.studioStatsNoData')}</p>
      )}
    </section>
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('ui.studioStatsTitle')}
          title={t('ui.studioStatsTitle')}
          className="grid size-8 shrink-0 place-items-center rounded-md border border-line text-muted hover:bg-surface-2"
        >
          <BarChart3 size={15} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="w-[min(94vw,720px)] max-w-none max-h-[90vh] overflow-auto">
        <DialogTitle>{t('ui.studioStatsTitle')}</DialogTitle>
        <p className="text-[12px] text-muted">
          {scope && project
            ? t('ui.activeProjectValue', project.name)
            : t('ui.studioStatsCurrentPreset')}
        </p>
        {failed ? (
          <p className="text-[12px]">{t('ui.studioStatsFailed')}</p>
        ) : !stats ? (
          <p className="text-[12px]">{t('ui.loading')}</p>
        ) : (
          <div className="space-y-3 text-[12px]">
            <p>
              {t(
                'ui.studioStatsSummaryValue',
                stats.generated,
                stats.picked,
                stats.scenesWithImages
              )}
            </p>
            {stats.averageGenerationMs != null && (
              <p>{t('ui.studioStatsDuration', (stats.averageGenerationMs / 1000).toFixed(1), stats.timedGenerations ?? 0)}</p>
            )}
            {stats.estimatedAnlas != null && (
              <p>{t('ui.studioStatsEstimatedAnlas', stats.estimatedAnlas, stats.pricedGenerations ?? 0)}</p>
            )}
            {table(stats.models, t('ui.studioStatsModel'), searchModelLabel)}
            {table(stats.artStyles, t('ui.studioStatsArtist'), (value) => value)}
            {usage && (
              <p className="text-muted">
                {t('ui.studioStatsGlobalAnlas', usage.today, usage.week)}
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
