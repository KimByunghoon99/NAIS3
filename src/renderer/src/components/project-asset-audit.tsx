import { useEffect, useState } from 'react'
import { Cloud, RefreshCw, Scan } from 'lucide-react'
import type { CustomProject } from '@shared/custom/project-bundle'
import { readR2Destination, r2DestinationKey, type R2Destination } from '@shared/r2-assets'
import type {
  ArtifactState,
  MaskState,
  ProjectAuditOutfit,
  ProjectAuditScene
} from '@shared/project-assets'
import type { MessageId } from '@shared/i18n'
import { useT } from '../lib/i18n'
import { useLayoutStore } from '../stores/layout-store'
import { openMaskTargets } from '../stores/mask-targets-store'
import { useProjectsStore } from '../stores/projects-store'
import { useScenesStore } from '../stores/scenes-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'

const blank: R2Destination = { account: '', bucket: '', prefix: '', publicBase: '' }
const status: Record<MaskState, MessageId> = {
  ready: 'ui.projectAssetReady',
  missing: 'ui.projectAssetMissing',
  unknown: 'ui.projectAssetUnknown',
  optional: 'ui.projectMaskOptional'
}

export function ProjectAssetAudit({
  project,
  generationActive,
  pendingSettings
}: {
  project: CustomProject
  generationActive: boolean
  pendingSettings: boolean
}): React.JSX.Element {
  const t = useT()
  const desktop = window.nais.runtime !== 'browser'
  const [outfits, setOutfits] = useState<ProjectAuditOutfit[]>([])
  const [stored, setStored] = useState<R2Destination>(blank)
  const [access, setAccess] = useState('')
  const [secret, setSecret] = useState('')
  const [connectedTarget, setConnectedTarget] = useState('')
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [r2, setR2] = useState<Record<string, ArtifactState>>({})
  const [r2Error, setR2Error] = useState<MessageId>()
  const [onlyMissing, setOnlyMissing] = useState(false)
  const key = r2DestinationKey(project.id)
  const valid = readR2Destination(stored)
  const account = valid?.account
  const bucket = valid?.bucket
  const target = account && bucket ? `${account}/${bucket}` : ''
  const connected = !!target && connectedTarget === target

  useEffect(() => {
    if (!desktop || !account || !bucket) return
    let current = true
    void window.nais
      .invoke('r2:localConnection', {
        action: 'status',
        destination: { account, bucket, prefix: '', publicBase: '' }
      })
      .then(({ connected }) => {
        if (current) setConnectedTarget(connected ? `${account}/${bucket}` : '')
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [account, bucket, desktop])

  useEffect(() => {
    let current = true
    void window.nais
      .invoke('settings:get', { key })
      .then(({ value }) => {
        if (current && value) setStored(readR2Destination(JSON.parse(value)) ?? blank)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [key])

  useEffect(() => {
    let current = true
    setReading(true)
    void window.nais
      .invoke('studio:projectAudit', { projectId: project.id })
      .then((result) => {
        if (current) setOutfits(result.outfits)
      })
      .catch(() => {
        if (current) toast(t('ui.projectOperationFailed'), 'error')
      })
      .finally(() => {
        if (current) setReading(false)
      })
    return () => {
      current = false
    }
  }, [project, t])

  async function inspect(): Promise<ProjectAuditOutfit[]> {
    const result = await window.nais.invoke('studio:projectAudit', { projectId: project.id })
    setOutfits(result.outfits)
    return result.outfits
  }

  async function refresh(): Promise<void> {
    setReading(true)
    try {
      await inspect()
    } catch {
      toast(t('ui.projectOperationFailed'), 'error')
    } finally {
      setReading(false)
    }
  }

  async function saveDestination(): Promise<void> {
    if (!valid) return
    await window.nais.invoke('settings:set', { key, value: JSON.stringify(valid) })
  }

  async function manageConnection(action: 'save' | 'forget'): Promise<void> {
    if (!valid) return
    setBusy(true)
    setR2Error(undefined)
    try {
      const result = await window.nais.invoke('r2:localConnection', {
        action,
        destination: valid,
        ...(action === 'save'
          ? { credentials: { accessKeyId: access, secretAccessKey: secret } }
          : {})
      })
      if (result.error) {
        setR2Error(
          result.error === 'unavailable' ? 'ui.r2LocalUnavailable' : 'ui.projectMissingR2Keys'
        )
        return
      }
      setConnectedTarget(result.connected ? target : '')
      setAccess('')
      setSecret('')
      setR2({})
      if (action === 'save') await saveDestination()
    } catch {
      toast(t('ui.projectOperationFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function checkR2(): Promise<void> {
    if (!valid) return
    setBusy(true)
    setR2({})
    setR2Error(undefined)
    try {
      await saveDestination()
      const rows = await inspect()
      const paths = [
        ...new Set(
          rows.flatMap((outfit) =>
            outfit.scenes.flatMap((scene) => scene.files.map((file) => file.r2Path))
          )
        )
      ]
      if (!paths.length) {
        setR2Error('ui.projectNoR2Files')
        return
      }
      const result = await window.nais.invoke('r2:checkProjectAssets', {
        destination: valid,
        paths,
        rememberSession: remember,
        ...(access && secret
          ? { credentials: { accessKeyId: access, secretAccessKey: secret } }
          : {})
      })
      setR2(Object.fromEntries(result.items.map((item) => [item.path, item.state])))
      if (result.error)
        setR2Error(
          result.error === 'missingCredentials'
            ? 'ui.projectMissingR2Keys'
            : 'ui.projectR2ReadFailed'
        )
    } catch {
      setR2Error('ui.projectR2ReadFailed')
    } finally {
      setAccess('')
      setSecret('')
      setBusy(false)
    }
  }

  function updateDestination(field: keyof R2Destination, value: string): void {
    setStored((previous) => ({ ...previous, [field]: value }))
    setR2({})
    setR2Error(undefined)
  }

  const artifacts = outfits.flatMap((outfit) => outfit.scenes.flatMap((scene) => scene.files))
  const pending = artifacts.filter(
    (file) =>
      !file.sourcePath ||
      file.mask === 'missing' ||
      file.local === 'missing' ||
      r2[file.r2Path] === 'missing' ||
      file.conflict
  )
  const valueClass = 'w-full rounded-md border border-line bg-paper px-2 py-1.5 text-[12px]'
  const states = (value: MaskState): React.JSX.Element => (
    <span
      className={
        value === 'missing'
          ? 'text-danger-ink'
          : value === 'ready'
            ? 'text-emerald-400'
            : 'text-muted'
      }
    >
      {t(status[value])}
    </span>
  )

  async function editScene(presetId: number, id: number): Promise<void> {
    await useScenesStore.getState().setActivePreset(presetId)
    useLayoutStore.getState().setCenterMode('scene')
    useScenesStore.getState().select(id)
  }

  async function openOutfit(audit: ProjectAuditOutfit): Promise<void> {
    const files = audit.scenes.flatMap((scene) => scene.files)
    const targets = files.flatMap((file, i) =>
      file.sourcePath && !file.conflict
        ? [
            {
              id: i + 1,
              name: file.name,
              assetCode: file.name.slice(0, -5),
              filePath: file.sourcePath
            }
          ]
        : []
    )
    if (!targets.length) return
    const projects = useProjectsStore.getState()
    if (projects.activeId !== project.id) await projects.activate(project.id)
    if (useProjectsStore.getState().activeId !== project.id) return
    const folder = project.workspace?.productionExportDir
    if (desktop && folder !== undefined)
      await window.nais.invoke('settings:set', { key: 'production_export_folder', value: folder })
    openMaskTargets(targets, audit.outfit.code)
  }

  function sceneMaskRule(audit: ProjectAuditOutfit, scene: ProjectAuditScene): React.JSX.Element {
    const ruleId = scene.presetId + ':' + scene.id
    const override = audit.outfit.maskOverrides?.[ruleId]
    return (
      <select
        aria-label={t('ui.projectSceneMaskRule', scene.name)}
        className="mt-1 block w-full max-w-32 rounded border border-line bg-paper px-1 py-0.5 text-[11px]"
        value={override === undefined ? '' : String(override)}
        disabled={pendingSettings || busy}
        onChange={(event) => {
          const workspace = project.workspace
          if (!workspace) return
          const record = { ...audit.outfit.maskOverrides }
          if (event.target.value === '') delete record[ruleId]
          else record[ruleId] = event.target.value === 'true'
          void useProjectsStore
            .getState()
            .configure(
              project.name,
              {
                ...workspace,
                outfits: workspace.outfits?.map((outfit) =>
                  outfit.code === audit.outfit.code ? { ...outfit, maskOverrides: record } : outfit
                )
              },
              project.id
            )
            .catch(() => toast(t('ui.projectOperationFailed'), 'error'))
        }}
      >
        <option value="">{t('ui.projectUseOutfitMask')}</option>
        <option value="true">{t('ui.projectMaskRequired')}</option>
        <option value="false">{t('ui.projectMaskOptional')}</option>
      </select>
    )
  }

  return (
    <section className="min-w-0 space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{t('ui.projectAssetCheck')}</h2>
          <p className="text-[12px] text-muted">
            {t('ui.projectAssetSummary', artifacts.length, pending.length)}
          </p>
        </div>
        <Button size="sm" variant="ghost" disabled={reading || busy} onClick={() => void refresh()}>
          <RefreshCw size={14} /> {t('ui.projectRefreshCheck')}
        </Button>
      </header>
      {desktop && (
        <div className="rounded-lg border border-line bg-surface p-3">
          <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
            <Cloud size={15} /> Cloudflare R2
          </h3>
          <div className="grid grid-cols-2 gap-2 text-[12px] 2xl:grid-cols-3">
            {(
              [
                ['account', 'ui.r2Account'],
                ['bucket', 'ui.r2Bucket'],
                ['prefix', 'ui.r2Prefix'],
                ['publicBase', 'ui.r2PublicBase']
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="space-y-1">
                <span>{t(label)}</span>
                <input
                  autoComplete="off"
                  disabled={busy}
                  className={valueClass}
                  value={stored[field]}
                  onChange={(event) => updateDestination(field, event.target.value)}
                />
              </label>
            ))}
            <label className="space-y-1">
              {t('ui.r2AccessKey')}
              <input
                autoComplete="off"
                type="password"
                disabled={busy}
                className={valueClass}
                value={access}
                onChange={(event) => setAccess(event.target.value)}
              />
            </label>
            <label className="space-y-1">
              {t('ui.r2SecretKey')}
              <input
                autoComplete="off"
                type="password"
                disabled={busy}
                className={valueClass}
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <label className="mr-auto flex items-center gap-1.5 text-muted">
              <input
                type="checkbox"
                checked={remember}
                disabled={busy}
                onChange={(event) => setRemember(event.target.checked)}
              />
              {t('ui.r2RememberSession')}
            </label>
            {connected && <span className="text-muted">{t('ui.r2LocalConnected')}</span>}
            {connected && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void manageConnection('forget')}
              >
                {t('ui.r2LocalForget')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={!valid || busy || !access.trim() || !secret.trim()}
              onClick={() => void manageConnection('save')}
            >
              {t('ui.r2LocalSave')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!valid || busy}
              onClick={() => {
                void saveDestination()
                  .then(() => toast(t('ui.saved'), 'success'))
                  .catch(() => toast(t('ui.projectOperationFailed'), 'error'))
              }}
            >
              {t('ui.projectSaveR2')}
            </Button>
            <Button
              size="sm"
              disabled={!valid || busy || reading || !!access !== !!secret}
              onClick={() => void checkR2()}
            >
              {t(busy ? 'ui.loading' : 'ui.projectCheckR2')}
            </Button>
          </div>
          {r2Error && <p className="mt-2 text-[12px] text-danger-ink">{t(r2Error)}</p>}
        </div>
      )}
      <label className="flex items-center gap-1.5 text-[12px] text-muted">
        <input
          type="checkbox"
          checked={onlyMissing}
          onChange={(event) => setOnlyMissing(event.target.checked)}
        />
        {t('ui.projectOnlyMissing')}
      </label>
      {outfits.map((audit) => (
        <div
          key={audit.outfit.code}
          className="overflow-hidden rounded-lg border border-line bg-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <h3 className="text-[13px] font-semibold">
              {audit.outfit.code} · {audit.outfit.name}
            </h3>
            <Button
              size="sm"
              variant="ghost"
              disabled={
                generationActive ||
                !audit.scenes.some((scene) =>
                  scene.files.some((file) => file.sourcePath && !file.conflict)
                )
              }
              onClick={() =>
                void openOutfit(audit).catch(() => toast(t('ui.projectOperationFailed'), 'error'))
              }
            >
              <Scan size={14} /> {t('ui.maskPage')}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-paper text-muted">
                <tr>
                  <th className="px-3 py-2">{t('ui.scene')}</th>
                  <th className="p-2">{t('ui.studioStatsPicked')}</th>
                  <th className="p-2">{t('ui.projectOutputFile')}</th>
                  <th className="p-2">{t('ui.maskPage')}</th>
                  {desktop && <th className="p-2">{t('ui.projectLocalFile')}</th>}
                  {desktop && <th className="p-2">R2</th>}
                </tr>
              </thead>
              <tbody>
                {audit.scenes.map((scene) => {
                  const shown = scene.files.filter((file) => !onlyMissing || pending.includes(file))
                  if (!shown.length && scene.files.length) return null
                  if (!scene.files.length)
                    return (
                      <tr key={scene.id} className="border-t border-line">
                        <th className="px-3 py-2 text-left font-normal">
                          <button
                            type="button"
                            className="hover:underline"
                            onClick={() => void editScene(scene.presetId, scene.id)}
                          >
                            {scene.name}
                          </button>
                        </th>
                        <td className="p-2">
                          {scene.pickedCount}/{scene.target}
                        </td>
                        <td className="p-2 text-danger-ink" colSpan={desktop ? 4 : 2}>
                          {t('ui.sceneAssetNeedsCode')}
                        </td>
                      </tr>
                    )
                  return shown.map((file, i) => (
                    <tr key={scene.id + ':' + file.name} className="border-t border-line">
                      {i === 0 && (
                        <>
                          <th className="px-3 py-2 text-left font-normal" rowSpan={shown.length}>
                            <button
                              type="button"
                              className="hover:underline"
                              onClick={() => void editScene(scene.presetId, scene.id)}
                            >
                              {scene.name}
                            </button>
                            {sceneMaskRule(audit, scene)}
                          </th>
                          <td className="p-2 whitespace-nowrap" rowSpan={shown.length}>
                            {scene.pickedCount}/{scene.target}
                          </td>
                        </>
                      )}
                      <td className="p-2">
                        <span title={file.r2Path}>{file.name}</span>
                        {file.conflict && (
                          <span className="ml-1 text-danger-ink">
                            {t('ui.projectAssetConflict')}
                          </span>
                        )}
                      </td>
                      <td className="p-2 whitespace-nowrap">{states(file.mask)}</td>
                      {desktop && <td className="p-2 whitespace-nowrap">{states(file.local)}</td>}
                      {desktop && (
                        <td className="p-2 whitespace-nowrap">
                          {states(r2[file.r2Path] ?? 'unknown')}
                        </td>
                      )}
                    </tr>
                  ))
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {!outfits.length && !reading && (
        <p className="text-[12px] text-muted">{t('ui.projectNoAuditOutfits')}</p>
      )}
    </section>
  )
}
