import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'
import { askConfirm, askText } from '../stores/dialog-store'
import { useGenerationStore } from '../stores/generation-store'
import { useProjectsStore } from '../stores/projects-store'
import { useScenesStore } from '../stores/scenes-store'
import { toast } from '../stores/toast-store'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

export function ProjectSwitcher(): React.JSX.Element {
  const t = useT()
  const { projects, activeId, loaded, busy, load, activate, saveCurrent, forget } =
    useProjectsStore()
  const presets = useScenesStore((state) => state.presets)
  const activePresetId = useScenesStore((state) => state.activePresetId)
  const changePreset = useScenesStore((state) => state.setActivePreset)
  const generating = useGenerationStore(
    (state) =>
      !!state.queue?.items.some((item) => item.state === 'generating' || item.state === 'pending')
  )
  const [open, setOpen] = useState(false)
  const [captureDirectory, setCaptureDirectory] = useState(false)
  const active = projects.find((item) => item.id === activeId)
  const linked = presets.filter((preset) => active?.workspace?.scenePresetIds.includes(preset.id))
  const disabled = !loaded || busy || generating
  const actionClass =
    'w-full rounded px-2 py-1.5 text-left text-[12px] hover:bg-surface-2 disabled:opacity-40'

  useEffect(() => {
    if (open && !loaded) void load().catch(() => toast(t('ui.projectOperationFailed'), 'error'))
  }, [open, loaded, load, t])

  const perform = async (operation: () => Promise<void>): Promise<void> => {
    try {
      await operation()
      setOpen(false)
    } catch {
      toast(t('ui.projectOperationFailed'), 'error')
    }
  }

  const snapshot = async (replaceCurrent: boolean): Promise<void> => {
    const current = replaceCurrent ? active : undefined
    const name = await askText(t('ui.projectName'), current?.name ?? '')
    if (name?.trim()) await perform(() => saveCurrent(name, captureDirectory, current?.id))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={active?.name ? t('ui.activeProjectValue', active.name) : t('ui.projects')}
          className="flex h-8 min-w-0 max-w-40 shrink items-center gap-1 rounded-md border border-line px-2 text-[12px] hover:bg-surface-2"
        >
          <span className="truncate">{active?.name ?? t('ui.projects')}</span>
          <ChevronDown size={12} className="shrink-0 text-muted" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 space-y-1 p-2">
        {generating && (
          <p className="px-2 text-[11px] text-muted">{t('ui.projectWaitForGeneration')}</p>
        )}
        <div className="max-h-48 overflow-y-auto">
          {projects.map((project) => (
            <button
              type="button"
              key={project.id}
              aria-pressed={project.id === activeId}
              disabled={disabled}
              className={actionClass}
              onClick={() => void perform(() => activate(project.id))}
            >
              {project.name}
            </button>
          ))}
          {active && (
            <button
              type="button"
              disabled={disabled}
              className={actionClass}
              onClick={() => void perform(() => activate(null))}
            >
              {t('ui.clearActiveProject')}
            </button>
          )}
        </div>
        {linked.length > 0 && (
          <div className="max-h-32 overflow-y-auto border-t border-line pt-1">
            <p className="px-2 text-[11px] text-muted">{t('ui.projectLinkedScenes')}</p>
            {linked.map((preset) => (
              <button
                type="button"
                key={preset.id}
                aria-pressed={preset.id === activePresetId}
                disabled={disabled}
                className={actionClass}
                onClick={() => void perform(() => changePreset(preset.id))}
              >
                {preset.name}
              </button>
            ))}
          </div>
        )}
        <div className="border-t border-line pt-1">
          {window.nais.runtime !== 'browser' && (
            <label className="flex items-center gap-2 px-2 py-1 text-[11px]">
              <input
                type="checkbox"
                checked={captureDirectory}
                onChange={(event) => setCaptureDirectory(event.target.checked)}
              />
              {t('ui.projectCaptureSceneDir')}
            </label>
          )}
          <button
            type="button"
            disabled={disabled}
            className={actionClass}
            onClick={() => void snapshot(false)}
          >
            {t('ui.saveCurrentProject')}
          </button>
          {active && (
            <>
              <button
                type="button"
                disabled={disabled}
                className={actionClass}
                onClick={() => void snapshot(true)}
              >
                {t('ui.updateCurrentProject')}
              </button>
              <button
                type="button"
                disabled={disabled}
                className={actionClass}
                onClick={async () => {
                  if (await askConfirm(t('ui.forgetProjectValue', active.name)))
                    await perform(() => forget(active.id))
                }}
              >
                {t('ui.forgetProject')}
              </button>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
