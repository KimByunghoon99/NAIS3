import { useEffect, useState } from 'react'
import { FolderOpen, Plus } from 'lucide-react'
import type { CustomProject, ProjectOutfit, ProjectWorkspace } from '@shared/custom/project-bundle'
import { normalizeOutfitCode } from '@shared/production-export'
import { useT } from '../lib/i18n'
import { askConfirm, askText } from '../stores/dialog-store'
import { useProjectsStore } from '../stores/projects-store'
import { useCharactersStore } from '../stores/characters-store'
import { useGenerationStore } from '../stores/generation-store'
import {
  normalizePresetParts,
  pickPresetParams,
  usePromptPresetsStore
} from '../stores/prompt-presets-store'
import { useScenesStore } from '../stores/scenes-store'
import { useLayoutStore } from '../stores/layout-store'
import { toast } from '../stores/toast-store'
import { ProjectAssetAudit } from './project-asset-audit'
import { Button } from './ui/button'

const emptyWorkspace: ProjectWorkspace = { characterIds: [], scenePresetIds: [], outfits: [] }
const inputClass = 'w-full rounded-md border border-line bg-paper px-2 py-1.5 text-[12px]'
const cardClass = 'space-y-3 rounded-lg border border-line bg-surface p-3'

export function ProjectDashboard(): React.JSX.Element {
  const t = useT()
  const store = useProjectsStore()
  const [selected, setSelected] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const generationActive = useGenerationStore(
    (state) =>
      !!state.queue?.items.some((item) => item.state === 'pending' || item.state === 'generating')
  )
  const project =
    store.projects.find((item) => item.id === selected) ??
    store.projects.find((item) => item.id === store.activeId) ??
    store.projects[0]

  useEffect(() => {
    if (!useProjectsStore.getState().loaded)
      void useProjectsStore
        .getState()
        .load()
        .catch(() => toast(t('ui.projectOperationFailed'), 'error'))
    void useScenesStore
      .getState()
      .loadPresets()
      .catch(() => toast(t('ui.projectOperationFailed'), 'error'))
    const styles = usePromptPresetsStore.getState()
    if (!styles.loaded)
      void styles.load().catch(() => toast(t('ui.projectOperationFailed'), 'error'))
    const characters = useCharactersStore.getState()
    if (!characters.loaded)
      void characters.load().catch(() => toast(t('ui.projectOperationFailed'), 'error'))
  }, [t])

  async function changeProject(id?: string): Promise<void> {
    if (dirty && !(await askConfirm(t('ui.projectDiscardSettings'), { danger: true }))) return
    if (id) {
      setDirty(false)
      setSelected(id)
      return
    }
    const name = await askText(t('ui.projectName'), '')
    if (!name?.trim()) return
    const created = await store.configure(name, emptyWorkspace)
    setDirty(false)
    setSelected(created)
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-3">
        <select
          aria-label={t('ui.projects')}
          value={project?.id ?? ''}
          disabled={!store.loaded || store.busy}
          className="min-w-44 max-w-72 rounded-md border border-line bg-paper px-2 py-1.5 text-[13px]"
          onChange={(event) =>
            void changeProject(event.target.value).catch(() =>
              toast(t('ui.projectOperationFailed'), 'error')
            )
          }
        >
          {!project && <option value="">{t('ui.projects')}</option>}
          {store.projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={!store.loaded || store.busy}
          onClick={() =>
            void changeProject().catch(() => toast(t('ui.projectOperationFailed'), 'error'))
          }
        >
          <Plus size={14} /> {t('ui.projectAdd')}
        </Button>
        {project?.id === store.activeId && (
          <span className="text-[12px] text-emerald-400">{t('ui.projectActive')}</span>
        )}
      </header>
      {project ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 items-start gap-4 overflow-auto p-4 xl:grid-cols-[minmax(22rem,0.8fr)_minmax(0,1.2fr)]">
          <ProjectSetup
            key={project.id}
            project={project}
            generationActive={generationActive}
            onChange={setDirty}
          />
          <ProjectAssetAudit
            key={project.id}
            project={project}
            generationActive={generationActive}
            pendingSettings={dirty}
          />
        </div>
      ) : (
        <p className="m-auto text-sm text-muted">
          {t(store.loaded ? 'ui.projectNoProjects' : 'ui.loading')}
        </p>
      )}
    </div>
  )
}

function ProjectSetup({
  project,
  generationActive,
  onChange
}: {
  project: CustomProject
  generationActive: boolean
  onChange: (dirty: boolean) => void
}): React.JSX.Element {
  const t = useT()
  const desktop = window.nais.runtime !== 'browser'
  const configure = useProjectsStore((state) => state.configure)
  const activate = useProjectsStore((state) => state.activate)
  const activeId = useProjectsStore((state) => state.activeId)
  const busy = useProjectsStore((state) => state.busy)
  const presets = useScenesStore((state) => state.presets)
  const artistPresets = usePromptPresetsStore((state) => state.presets)
  const characters = useCharactersStore((state) => state.items)
  const [name, setName] = useState(project.name)
  const [workspace, setWorkspace] = useState(project.workspace ?? emptyWorkspace)
  const [working, setWorking] = useState(false)
  const outfits = workspace.outfits ?? []
  const linked = new Set(outfits.flatMap((outfit) => outfit.scenePresetIds))
  const dirty =
    name !== project.name ||
    JSON.stringify(workspace) !== JSON.stringify(project.workspace ?? emptyWorkspace)
  const disabled = working || busy

  useEffect(() => {
    onChange(dirty)
  }, [dirty, onChange])
  useEffect(() => {
    setName(project.name)
    setWorkspace(project.workspace ?? emptyWorkspace)
  }, [project])

  function patch(values: Partial<ProjectWorkspace>): void {
    setWorkspace((current) => ({ ...current, ...values }))
  }

  function updateOutfit(index: number, change: Partial<ProjectOutfit>): void {
    setWorkspace((value) => ({
      ...value,
      outfits: (value.outfits ?? []).map((outfit, i) =>
        i === index ? { ...outfit, ...change } : outfit
      )
    }))
  }

  function linkPreset(index: number, presetId: number): void {
    setWorkspace((current) => ({
      ...current,
      defaultScenePresetId: current.defaultScenePresetId ?? presetId,
      scenePresetIds: [...new Set([...current.scenePresetIds, presetId])],
      outfits: (current.outfits ?? []).map((row, i) =>
        i === index
          ? { ...row, scenePresetIds: [...new Set([...row.scenePresetIds, presetId])] }
          : row
      )
    }))
  }

  async function chooseFolder(field: 'sceneSaveDir' | 'productionExportDir'): Promise<void> {
    const folder = await window.nais.invoke('studio:chooseProjectFolder', {
      directory: workspace[field]
    })
    if (folder.directory) patch({ [field]: folder.directory })
  }

  async function addOutfit(): Promise<void> {
    let next = 1
    while (outfits.some((outfit) => outfit.code.toLowerCase() === 'n' + next)) next++
    const code = 'N' + next
    patch({ outfits: [...outfits, { code, name: code, scenePresetIds: [], maskRequired: true }] })
  }

  async function save(apply: boolean): Promise<void> {
    if (!name.trim() || (apply && generationActive)) return
    setWorking(true)
    try {
      const normalized = {
        ...workspace,
        outfits: outfits.map((outfit) => ({
          ...outfit,
          code: outfit.code.trim(),
          name: outfit.name.trim(),
          r2Folder: outfit.r2Folder?.trim() || undefined
        }))
      }
      await configure(name, normalized, project.id)
      setWorkspace(normalized)
      setName(name.trim())
      if (apply) await activate(project.id)
      onChange(false)
      toast(t('ui.saved'), 'success')
    } catch {
      toast(t('ui.projectOperationFailed'), 'error')
    } finally {
      setWorking(false)
    }
  }

  async function makePreset(index: number): Promise<void> {
    const name = await askText(
      t('ui.projectNewScenePreset'),
      project.name + ' ' + outfits[index].code
    )
    if (!name?.trim()) return
    const { id } = await window.nais.invoke('scenePresets:create', { name: name.trim() })
    await useScenesStore.getState().loadPresets()
    linkPreset(index, id)
  }

  async function bringScenes(presetId: number): Promise<void> {
    const result = await window.nais.invoke('scenes:importJson', { presetId })
    if (result.canceled) return
    if (result.unrecognized) toast(t('ui.projectSceneImportFailed'), 'error')
    else toast(t('ui.projectSceneImportCount', result.count), 'success')
    await useScenesStore.getState().load()
    if (!dirty) await configure(name, workspace, project.id)
  }

  async function saveStyleProfile(): Promise<void> {
    const title = await askText(t('ui.artistProfileName'), project.name)
    if (!title?.trim()) return
    const { request, promptSplitEnabled } = useGenerationStore.getState()
    const profiles = usePromptPresetsStore.getState()
    const id = await profiles.create(title.trim(), request.prompt, request.negativePrompt, {
      ...pickPresetParams(request),
      artistProfile: {}
    })
    const parts = promptSplitEnabled ? normalizePresetParts(request.promptParts) : null
    if (parts) await profiles.update(id, { promptParts: parts })
    patch({ artistPresetId: id })
  }

  const action = (operation: () => Promise<unknown>): void => {
    void operation().catch(() => toast(t('ui.projectOperationFailed'), 'error'))
  }

  return (
    <section className="space-y-3">
      <div className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t('ui.projectSettings')}</h2>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || !dirty}
              onClick={() => void save(false)}
            >
              {t('ui.projectSaveSettings')}
            </Button>
            <Button
              size="sm"
              disabled={disabled || generationActive || (!dirty && activeId === project.id)}
              onClick={() => void save(true)}
            >
              {t('ui.projectApplySettings')}
            </Button>
          </div>
        </div>
        {dirty && <p className="text-[12px] text-amber-400">{t('ui.projectUnsavedSettings')}</p>}
        <label className="block space-y-1 text-[12px]">
          <span>{t('ui.projectName')}</span>
          <input
            value={name}
            className={inputClass}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {desktop &&
          (
            [
              ['sceneSaveDir', 'ui.projectGenerationFolder'],
              ['productionExportDir', 'ui.projectOutputFolder']
            ] as const
          ).map(([field, label]) => (
            <div key={field} className="space-y-1 text-[12px]">
              <div>{t(label)}</div>
              <div className="flex items-center gap-1">
                <output
                  title={workspace[field]}
                  className="min-w-0 flex-1 truncate rounded-md bg-paper px-2 py-1.5 text-muted"
                >
                  {workspace[field] || t('ui.none')}
                </output>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => action(() => chooseFolder(field))}
                >
                  <FolderOpen size={14} /> {t('ui.productionExportFolder')}
                </Button>
                {workspace[field] && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => patch({ [field]: '' })}
                  >
                    {t('ui.clear')}
                  </Button>
                )}
              </div>
            </div>
          ))}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-[12px]">
            <span>{t('ui.projectArtistProfile')}</span>
            <select
              className={inputClass}
              value={workspace.artistPresetId ?? ''}
              onChange={(event) =>
                patch({ artistPresetId: Number(event.target.value) || undefined })
              }
            >
              <option value="">{t('ui.none')}</option>
              {artistPresets
                .filter((preset) => preset.params?.artistProfile)
                .map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="space-y-1 text-[12px]">
            <span>{t('ui.projectDefaultScenePreset')}</span>
            <select
              className={inputClass}
              value={workspace.defaultScenePresetId ?? ''}
              onChange={(event) =>
                patch({ defaultScenePresetId: Number(event.target.value) || undefined })
              }
            >
              <option value="">{t('ui.none')}</option>
              {presets
                .filter((preset) => workspace.scenePresetIds.includes(preset.id))
                .map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={() => action(saveStyleProfile)}
        >
          {t('ui.projectSaveCurrentStyle')}
        </Button>
        <fieldset className="min-w-0 space-y-1 text-[12px]">
          <legend>{t('ui.projectCharacters')}</legend>
          <div className="grid max-h-28 grid-cols-2 gap-x-2 gap-y-1 overflow-auto rounded-md bg-paper p-2">
            {characters.map((character) => (
              <label key={character.id} className="flex min-w-0 items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={workspace.characterIds.includes(character.id)}
                  onChange={(event) =>
                    patch({
                      characterIds: event.target.checked
                        ? [...workspace.characterIds, character.id]
                        : workspace.characterIds.filter((id) => id !== character.id)
                    })
                  }
                />
                <span className="truncate">{character.name}</span>
              </label>
            ))}
            {!characters.length && (
              <span className="text-muted">{t('ui.addACharacterToGetStarted')}</span>
            )}
          </div>
        </fieldset>
      </div>
      <div className={cardClass}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t('ui.projectOutfits')}</h2>
          <Button size="sm" variant="ghost" disabled={disabled} onClick={() => void addOutfit()}>
            <Plus size={14} /> {t('ui.projectAddOutfit')}
          </Button>
        </div>
        {!outfits.length && (
          <p className="text-[12px] text-muted">{t('ui.projectNoAuditOutfits')}</p>
        )}
        {outfits.map((outfit, i) => (
          <div key={i} className="space-y-2 rounded-md border border-line p-2 text-[12px]">
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
              <label className="space-y-1">
                {t('ui.projectOutfitCode')}
                <input
                  aria-invalid={!normalizeOutfitCode(outfit.code)}
                  className={inputClass}
                  value={outfit.code}
                  onChange={(event) => updateOutfit(i, { code: event.target.value })}
                />
              </label>
              <label className="space-y-1">
                {t('ui.projectOutfitName')}
                <input
                  className={inputClass}
                  value={outfit.name}
                  onChange={(event) => updateOutfit(i, { name: event.target.value })}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={outfit.maskRequired}
                  onChange={(event) => updateOutfit(i, { maskRequired: event.target.checked })}
                />
                {t('ui.projectMaskRequired')}
              </label>
              <label className="min-w-36 flex-1 space-y-1">
                {t('ui.projectR2OutfitFolder')}
                <input
                  className={inputClass}
                  placeholder={outfit.code}
                  value={outfit.r2Folder ?? ''}
                  onChange={(event) =>
                    updateOutfit(i, { r2Folder: event.target.value || undefined })
                  }
                />
              </label>
            </div>
            {outfit.scenePresetIds.map((id) => (
              <div
                key={id}
                className="flex flex-wrap items-center gap-1 rounded-md bg-paper px-2 py-1"
              >
                <button
                  type="button"
                  className="mr-auto truncate hover:underline"
                  onClick={() =>
                    action(async () => {
                      if (
                        dirty &&
                        !(await askConfirm(t('ui.projectDiscardSettings'), { danger: true }))
                      )
                        return
                      await useScenesStore.getState().setActivePreset(id)
                      useLayoutStore.getState().setCenterMode('scene')
                    })
                  }
                >
                  {presets.find((row) => row.id === id)?.name ?? String(id)}
                </button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => action(() => bringScenes(id))}
                >
                  JSON
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() =>
                    action(async () => {
                      const label = await askText(
                        t('ui.projectRenameScenePreset'),
                        presets.find((row) => row.id === id)?.name ?? ''
                      )
                      if (label?.trim())
                        await useScenesStore.getState().renamePreset(id, label.trim())
                    })
                  }
                >
                  {t('ui.projectRenameScenePreset')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    updateOutfit(i, {
                      scenePresetIds: outfit.scenePresetIds.filter((value) => value !== id)
                    })
                  }
                >
                  {t('ui.projectUnlinkScenePreset')}
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-1">
              <select
                aria-label={t('ui.projectAttachScenePreset')}
                value=""
                className="min-w-24 flex-1 rounded border border-line bg-paper p-1"
                onChange={(event) => {
                  const id = Number(event.target.value)
                  if (id) linkPreset(i, id)
                }}
              >
                <option value="">{t('ui.projectAttachScenePreset')}</option>
                {presets
                  .filter((preset) => !linked.has(preset.id))
                  .map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
              </select>
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => action(() => makePreset(i))}
              >
                {t('ui.projectNewScenePreset')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => patch({ outfits: outfits.filter((_, index) => index !== i) })}
              >
                {t('ui.projectRemoveOutfit')}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
