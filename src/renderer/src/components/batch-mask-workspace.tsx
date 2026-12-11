import { useEffect, useRef, useState } from 'react'
import { readMaskDraft, type MaskDraft } from '@shared/mask-copy'
import {
  matchingProductionCode,
  normalizeOutfitCode,
  numberProductionExports,
  parseProductionRules
} from '@shared/production-export'
import { sceneNameAssetCode } from '@shared/scene-assets'
import { readRegionExamples } from '@shared/region-preferences'
import {
  composeMaskDraft,
  openMaskSource,
  regionMaskData,
  renderProductionCopy
} from '../lib/local-mask-files'
import { createRegionClient, preferenceKey } from '../lib/region-client'
import { useT } from '../lib/i18n'
import { toast } from '../stores/toast-store'
import { askConfirm } from '../stores/dialog-store'
import { LocalMaskEditor } from './local-mask-editor'
import { Button } from './ui/button'
import type { BatchMaskTarget } from '../stores/mask-targets-store'

type Entry = {
  target: BatchMaskTarget
  draft?: MaskDraft
  state?: 'ready' | 'empty' | 'failed' | 'approved'
}

export function BatchMaskWorkspace({
  targets,
  sourceControls,
  outfitHint
}: {
  targets: BatchMaskTarget[]
  sourceControls: React.ReactNode
  outfitHint?: string
}): React.JSX.Element {
  const t = useT()
  const [results, setResults] = useState<Record<number, Entry>>({})
  const rows = targets.map((target) => {
    const result = results[target.id]
    return result?.target.filePath === target.filePath ? { ...result, target } : { target }
  })
  const [selected, setSelected] = useState<Set<number> | null>(null)
  const [currentId, setCurrentId] = useState<number>()
  const [editorRevision, setEditorRevision] = useState(0)
  const dirty = useRef(false)
  const [query, setQuery] = useState('')
  const visibleRows = rows.filter(({ target }) =>
    target.name.toLowerCase().includes(query.trim().toLowerCase())
  )
  const chosenRows = selected ? rows.filter(({ target }) => selected.has(target.id)) : rows
  const choose = (id: number): void => {
    setSelected((previous) => {
      const next = new Set(previous ?? rows.map((row) => row.target.id))
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const [busy, setBusy] = useState(false)
  const [format, setFormat] = useState<'png' | 'webp' | 'mask'>('webp')
  const [completed, setCompleted] = useState(0)
  const [directory, setDirectory] = useState<string | null>(null)
  const [useOutfitFolder, setUseOutfitFolder] = useState(true)
  const [outfit, setOutfit] = useState(outfitHint ?? 'N1')
  const [numberMode, setNumberMode] = useState<'sequence' | 'scene'>(
    outfitHint ? 'scene' : 'sequence'
  )
  const ruleFile = useRef<HTMLInputElement>(null)
  const [rules, setRules] = useState(new Map<string, string>())
  const [startNumber, setStartNumber] = useState('1')
  const [includeUnmasked, setIncludeUnmasked] = useState(false)
  const desktop = window.nais.runtime !== 'browser'
  const client = useRef<ReturnType<typeof createRegionClient> | null>(null)
  const item = rows.find((row) => row.target.id === currentId) ?? rows[0]

  useEffect(() => () => client.current?.close(), [])
  useEffect(() => {
    let live = true
    if (desktop)
      void window.nais
        .invoke('images:productionFolder', {})
        .then((result) => {
          if (live) setDirectory(result.directory)
        })
        .catch(() => {})
    void window.nais
      .invoke('settings:get', { key: 'production_export_options' })
      .then(({ value }) => {
        if (!live || !value) return
        const options = JSON.parse(value)
        setUseOutfitFolder(options.useOutfitFolder !== false)
        setOutfit(outfitHint ?? normalizeOutfitCode(options.outfit) ?? 'N1')
        setNumberMode(outfitHint || options.numberMode === 'scene' ? 'scene' : 'sequence')
        setIncludeUnmasked(options.includeUnmasked === true)
        if (typeof options.rules === 'string') setRules(parseProductionRules(options.rules))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [desktop, outfitHint])

  async function chooseDirectory(): Promise<string | null> {
    const result = await window.nais.invoke('images:productionFolder', { choose: true })
    setDirectory(result.directory)
    return result.directory
  }

  async function suggestAll(): Promise<void> {
    setBusy(true)
    setCompleted(0)
    try {
      const { value } = await window.nais.invoke('settings:get', { key: preferenceKey })
      const examples = readRegionExamples(JSON.parse(value ?? 'null'))
      if (
        examples.filter((row) => row.label === 'cover').length < 2 ||
        examples.filter((row) => row.label === 'keep').length < 2
      ) {
        toast(t('ui.batchMaskNeedsExamples'), 'info')
        return
      }
      const runner = createRegionClient()
      client.current = runner
      for (const row of chosenRows) {
        if (client.current !== runner) break
        let next: Entry
        try {
          const source = await openMaskSource(row.target.filePath)
          const { mask: suggestion } = await runner.suggest(source.base64, [], examples)
          if (suggestion.width !== source.width || suggestion.height !== source.height)
            throw new Error('Mask dimensions do not match')
          next = suggestion.data.some(Boolean)
            ? {
                target: row.target,
                state: 'ready',
                draft: { maskBase64: await regionMaskData(suggestion), fill: 'white' }
              }
            : { target: row.target, state: 'empty' }
        } catch {
          next = { target: row.target, state: 'failed' }
        }
        if (client.current !== runner) break
        setResults((items) => ({ ...items, [row.target.id]: next }))
        setCompleted((count) => count + 1)
      }
    } catch {
      toast(t('ui.regionAssistFailed'), 'error')
    } finally {
      client.current?.close()
      client.current = null
      setBusy(false)
    }
  }

  async function confirmLeaving(): Promise<boolean> {
    if (dirty.current && !(await askConfirm(t('ui.maskDiscardChanges'), { danger: true })))
      return false
    dirty.current = false
    return true
  }

  async function openImage(id: number): Promise<void> {
    if (id === item?.target.id || !(await confirmLeaving())) return
    setCurrentId(id)
  }

  async function approve(): Promise<void> {
    if (!item?.draft || !(await confirmLeaving())) return
    setBusy(true)
    try {
      const source = await openMaskSource(item.target.filePath)
      const stored = readMaskDraft(
        (await window.nais.invoke('settings:get', { key: source.key })).value
      )
      const layers =
        stored?.layers ??
        (stored
          ? [
              {
                id: crypto.randomUUID(),
                name: t('ui.localMaskLayerValue', 1),
                visible: true,
                maskBase64: stored.maskBase64,
                fill: stored.fill
              }
            ]
          : [])
      const merged = await composeMaskDraft(source.width, source.height, [
        ...layers,
        {
          id: crypto.randomUUID(),
          name: t('ui.localMaskLayerValue', layers.length + 1),
          visible: true,
          ...item.draft
        }
      ])
      await window.nais.invoke('settings:set', { key: source.key, value: JSON.stringify(merged) })
      setResults((items) => ({
        ...items,
        [item.target.id]: { target: item.target, state: 'approved' }
      }))
      setEditorRevision((value) => value + 1)
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function exportAll(): Promise<void> {
    setBusy(true)
    let failed = 0
    try {
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()
      let count = 0
      let bytes = 0
      const manifest: { image: string; mask: string; width: number; height: number }[] = []
      for (const { target } of chosenRows) {
        try {
          const source = await openMaskSource(target.filePath)
          const { value } = await window.nais.invoke('settings:get', { key: source.key })
          const draft = readMaskDraft(value)
          if (!draft) continue
          const result =
            format === 'mask'
              ? new Blob([Uint8Array.from(atob(draft.maskBase64), (char) => char.charCodeAt(0))], {
                  type: 'image/png'
                })
              : await renderProductionCopy(source, draft, format)
          if (!result) continue
          bytes += result.size
          if (bytes > 500 * 1024 * 1024) throw new RangeError('Mask archive too large')
          const name = (target.assetCode || target.name)
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
            .slice(0, 90)
            .trim()
          const file = target.id + '-' + name + (format === 'mask' ? '-mask.png' : '.' + format)
          zip.file(file, await result.arrayBuffer())
          if (format === 'mask')
            manifest.push({
              image: target.name,
              mask: file,
              width: source.width,
              height: source.height
            })
          count++
        } catch (error) {
          if (error instanceof RangeError) throw error
          failed++
        }
      }
      if (!count) {
        toast(t('ui.batchMaskExported', 0, failed), 'info')
        return
      }
      if (format === 'mask')
        zip.file('masks.json', JSON.stringify({ version: 1, items: manifest }, null, 2))
      const data = await zip.generateAsync({ type: 'uint8array' })
      const { saved } = await window.nais.invoke('images:saveMaskArchive', { data })
      if (saved) toast(t('ui.batchMaskExported', count, failed), 'success')
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function exportNumbered(): Promise<void> {
    const article = useOutfitFolder ? normalizeOutfitCode(outfit) : null
    if (
      (useOutfitFolder && !article) ||
      format === 'mask' ||
      (numberMode === 'sequence' && !/^[1-9]\d{0,5}$/.test(startNumber))
    )
      return
    setBusy(true)
    let saved = 0
    let skipped = 0
    let failed = 0
    try {
      const selectedDirectory = desktop ? (directory ?? (await chooseDirectory())) : null
      if (desktop && !selectedDirectory) return
      await window.nais.invoke('settings:set', {
        key: 'production_export_options',
        value: JSON.stringify({
          outfit: normalizeOutfitCode(outfit),
          useOutfitFolder,
          numberMode,
          includeUnmasked,
          rules: [...rules].map(([name, value]) => name + '=' + value).join('\n')
        })
      })
      const pending: { row: Entry; draft: MaskDraft | null }[] = []
      for (const row of chosenRows) {
        try {
          const source = await openMaskSource(row.target.filePath)
          const draft = readMaskDraft(
            (await window.nais.invoke('settings:get', { key: source.key })).value
          )
          if (draft || (includeUnmasked && row.state !== 'ready')) pending.push({ row, draft })
          else skipped++
        } catch {
          failed++
        }
      }
      const codes: (string | null)[] = []
      for (const { row } of pending) {
        const target = row.target
        let ruleCode = numberMode === 'scene' ? matchingProductionCode(rules, target.name) : null
        if (
          numberMode === 'scene' &&
          rules.size &&
          !ruleCode &&
          !target.assetCode &&
          !sceneNameAssetCode(target.name)
        ) {
          try {
            const response = await window.nais.invoke('images:readMetadata', {
              filePath: target.filePath
            })
            if ('meta' in response)
              ruleCode = matchingProductionCode(rules, target.name, response.meta.prompt)
          } catch {
            // A library file may have no readable generation metadata.
          }
        }
        codes.push(ruleCode ?? target.assetCode ?? sceneNameAssetCode(target.name))
      }
      const names = numberProductionExports(codes, numberMode, Number(startNumber))
      const zip = !desktop ? new (await import('jszip')).default() : null
      let totalBytes = 0
      for (let i = 0; i < pending.length; i++) {
        const name = names[i]
        const { row, draft } = pending[i]
        if (!name) {
          skipped++
          continue
        }
        try {
          const source = await openMaskSource(row.target.filePath)
          const result = await renderProductionCopy(source, draft, format)
          if (!result) {
            skipped++
            continue
          }
          const data = new Uint8Array(await result.arrayBuffer())
          const file = name + '.' + format
          if (zip) {
            totalBytes += data.length
            if (totalBytes > 500 * 1024 * 1024) throw new RangeError('Export archive too large')
            zip.file(article ? article + '/' + file : file, data)
            saved++
          } else if (selectedDirectory) {
            const outcome = await window.nais.invoke('images:saveProductionFile', {
              directory: selectedDirectory,
              outfit: article,
              name: file,
              data
            })
            if (outcome.saved) saved++
            else skipped++
          }
        } catch (error) {
          if (error instanceof RangeError) throw error
          failed++
        }
      }
      if (zip && saved) {
        const result = await window.nais.invoke('images:saveMaskArchive', {
          data: await zip.generateAsync({ type: 'uint8array' })
        })
        if (!result.saved) return
      }
      toast(t('ui.productionExportResult', saved, skipped, failed), saved ? 'success' : 'info')
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const batchControls = (
    <div className="flex flex-wrap items-center gap-2">
      {window.nais.runtime !== 'browser' && (
        <Button disabled={busy || chosenRows.length === 0} onClick={() => void suggestAll()}>
          {t('ui.batchMaskSuggest')}
        </Button>
      )}
      {completed > 0 && (
        <span className="text-[12px]">
          {completed} / {chosenRows.length}
        </span>
      )}
      {busy && client.current && (
        <Button
          variant="ghost"
          onClick={() => {
            client.current?.close()
            client.current = null
          }}
        >
          {t('ui.cancel')}
        </Button>
      )}
    </div>
  )
  const imageList = (
    <div className="min-h-0 flex-1 space-y-1 overflow-auto">
      {visibleRows.map((row) => (
        <div
          key={row.target.id}
          className={
            row.target.id === item?.target.id
              ? 'flex items-center rounded-md border border-accent/40 bg-accent/10'
              : 'flex items-center rounded-md border border-transparent hover:bg-surface-2'
          }
        >
          {
            <input
              type="checkbox"
              className="ml-2 shrink-0 accent-[var(--color-accent)]"
              aria-label={row.target.name}
              checked={selected?.has(row.target.id) ?? true}
              disabled={busy}
              onChange={() => choose(row.target.id)}
            />
          }
          <button
            type="button"
            aria-current={row.target.id === item?.target.id ? 'true' : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[12px]"
            onClick={() => void openImage(row.target.id)}
          >
            {row.target.thumbnailUrl && (
              <img
                className="size-10 shrink-0 rounded object-cover"
                src={row.target.thumbnailUrl}
                alt=""
              />
            )}
            <span className="truncate">{row.target.name}</span>
            {row.state === 'ready'
              ? ' •'
              : row.state === 'approved'
                ? ' ✓'
                : row.state === 'failed'
                  ? ' !'
                  : ''}
          </button>
        </div>
      ))}
    </div>
  )

  const exportControls = (
    <div className="flex flex-wrap items-center gap-2">
      {item?.draft && (
        <Button variant="ghost" disabled={busy} onClick={() => void approve()}>
          {t('ui.regionAssistApply')}
        </Button>
      )}
      <select
        aria-label={t('ui.localMaskFormat')}
        value={format}
        onChange={(event) => setFormat(event.target.value as 'png' | 'webp' | 'mask')}
        className="rounded border border-line bg-surface-2 p-1"
      >
        <option value="webp">WebP</option>
        <option value="png">PNG</option>
        <option value="mask">{t('ui.batchMaskPngMasks')}</option>
      </select>
      <Button disabled={busy || !chosenRows.length} onClick={() => void exportAll()}>
        {t('ui.batchMaskExport')}
      </Button>
    </div>
  )
  const numberingControls = (
    <div className="space-y-2 rounded border border-line p-2 text-[12px]">
      {desktop && (
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void chooseDirectory().catch(() => toast(t('ui.localMaskSaveFailed'), 'error'))
            }
          >
            {t('ui.productionExportFolder')}
          </Button>
          <span title={directory ?? ''} className="truncate text-muted">
            {directory}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={useOutfitFolder}
            disabled={busy}
            onChange={(event) => setUseOutfitFolder(event.target.checked)}
          />
          {t('ui.productionExportUseOutfitFolder')}
        </label>
        {useOutfitFolder && (
          <label className="flex items-center gap-1">
            {t('ui.productionExportOutfit')}
            <input
              value={outfit}
              disabled={busy}
              onChange={(event) => setOutfit(event.target.value)}
              className="w-20 rounded border border-line bg-surface-2 px-2 py-1"
            />
          </label>
        )}
        <select
          aria-label={t('ui.productionExportNumbering')}
          value={numberMode}
          className="rounded border border-line bg-surface-2 p-1"
          onChange={(event) => setNumberMode(event.target.value as 'sequence' | 'scene')}
        >
          <option value="sequence">{t('ui.productionExportSequence')}</option>
          <option value="scene">{t('ui.productionExportSceneCode')}</option>
        </select>
        {numberMode === 'sequence' && (
          <input
            aria-label={t('ui.productionExportStart')}
            type="number"
            min={1}
            max={999999}
            value={startNumber}
            onChange={(event) => setStartNumber(event.target.value)}
            className="w-20 rounded border border-line bg-surface-2 px-2 py-1"
          />
        )}
        {numberMode === 'scene' && (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => ruleFile.current?.click()}
            >
              {t('ui.productionExportRules', rules.size)}
            </Button>
            <input
              ref={ruleFile}
              type="file"
              accept=".txt,text/plain"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (!file) return
                if (file.size > 1024 * 1024) {
                  toast(t('ui.productionExportInvalidRules'), 'error')
                  return
                }
                void file
                  .text()
                  .then((text) => setRules(parseProductionRules(text)))
                  .catch(() => toast(t('ui.productionExportInvalidRules'), 'error'))
              }}
            />
          </>
        )}
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={includeUnmasked}
            onChange={(event) => setIncludeUnmasked(event.target.checked)}
          />
          {t('ui.productionExportIncludeUnmasked')}
        </label>
        <Button
          size="sm"
          disabled={
            busy ||
            !chosenRows.length ||
            format === 'mask' ||
            (useOutfitFolder && !normalizeOutfitCode(outfit)) ||
            (numberMode === 'sequence' && !/^[1-9]\d{0,5}$/.test(startNumber))
          }
          onClick={() => void exportNumbered()}
        >
          {t('ui.productionExportNumbered')}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)_minmax(12rem,16rem)]">
      <aside className="flex min-h-0 flex-col gap-2 border-r border-line bg-surface px-3 py-3">
        {sourceControls}
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t('ui.maskSearchImages')}
          placeholder={t('ui.maskSearchImages')}
          className="w-full rounded border border-line bg-paper px-2 py-1 text-[12px]"
        />
        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(null)}>
            {t('ui.selectAll')}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(new Set())}>
            {t('ui.clear')}
          </Button>
          <span className="text-muted">{t('ui.valueSelected', chosenRows.length)}</span>
        </div>
        {imageList}
        {batchControls}
      </aside>
      <div className="flex min-h-0 min-w-0 p-3">
        {item ? (
          <LocalMaskEditor
            key={item.target.filePath + ':' + editorRevision}
            filePath={item.target.filePath}
            onDirtyChange={(value) => {
              dirty.current = value
            }}
            suggestedMaskBase64={item.draft?.maskBase64}
          />
        ) : (
          <p className="m-auto text-sm text-muted">{t('ui.maskNoImages')}</p>
        )}
      </div>
      <aside className="min-h-0 space-y-3 overflow-auto border-l border-line bg-surface px-3 py-3 text-[13px]">
        <h2 className="font-medium">{t('ui.export')}</h2>
        {exportControls}
        {numberingControls}
      </aside>
    </div>
  )
}
