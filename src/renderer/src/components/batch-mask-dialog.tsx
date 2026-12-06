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
import { LocalMaskEditor } from './local-mask-editor'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

export type BatchMaskTarget = {
  id: number
  name: string
  filePath: string
  assetCode?: string | null
}
type Entry = {
  target: BatchMaskTarget
  draft?: MaskDraft
  state?: 'ready' | 'empty' | 'failed' | 'approved'
}

export function BatchMaskDialog({
  targets,
  close
}: {
  targets: BatchMaskTarget[]
  close: () => void
}): React.JSX.Element {
  const t = useT()
  const [rows, setRows] = useState<Entry[]>(() => targets.map((target) => ({ target })))
  const [index, setIndex] = useState(0)
  const [image, setImage] = useState('')
  const [mask, setMask] = useState<MaskDraft | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [format, setFormat] = useState<'png' | 'webp' | 'mask'>('webp')
  const [completed, setCompleted] = useState(0)
  const [directory, setDirectory] = useState<string | null>(null)
  const [outfit, setOutfit] = useState('N1')
  const [numberMode, setNumberMode] = useState<'sequence' | 'scene'>('sequence')
  const ruleFile = useRef<HTMLInputElement>(null)
  const [rules, setRules] = useState(new Map<string, string>())
  const [startNumber, setStartNumber] = useState('1')
  const [includeUnmasked, setIncludeUnmasked] = useState(false)
  const desktop = window.nais.runtime !== 'browser'
  const client = useRef<ReturnType<typeof createRegionClient> | null>(null)
  const item = rows[index]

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
        setOutfit(normalizeOutfitCode(options.outfit) ?? 'N1')
        setNumberMode(options.numberMode === 'scene' ? 'scene' : 'sequence')
        setIncludeUnmasked(options.includeUnmasked === true)
        if (typeof options.rules === 'string') setRules(parseProductionRules(options.rules))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [desktop])

  async function chooseDirectory(): Promise<string | null> {
    const result = await window.nais.invoke('images:productionFolder', { choose: true })
    setDirectory(result.directory)
    return result.directory
  }

  useEffect(() => {
    if (!item || editing) return
    let live = true
    setImage('')
    setMask(null)
    void openMaskSource(item.target.filePath)
      .then(async (source) => {
        const draft =
          item.draft ??
          readMaskDraft((await window.nais.invoke('settings:get', { key: source.key })).value)
        if (!live) return
        setMask(draft)
        setImage(source.base64)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [item, editing])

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
      for (const row of rows) {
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
        setRows((items) => items.map((item) => (item.target.id === row.target.id ? next : item)))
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

  async function approve(): Promise<void> {
    if (!item?.draft) return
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
      setRows((items) =>
        items.map((row) =>
          row.target.id === item.target.id ? { target: row.target, state: 'approved' } : row
        )
      )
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
      for (const { target } of rows) {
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
    const article = normalizeOutfitCode(outfit)
    if (
      !article ||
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
          outfit: article,
          numberMode,
          includeUnmasked,
          rules: [...rules].map(([name, value]) => name + '=' + value).join('\n')
        })
      })
      const pending: { row: Entry; draft: MaskDraft | null }[] = []
      for (const row of rows) {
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
            zip.file(article + '/' + file, data)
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

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy && !editing) close()
      }}
    >
      <DialogContent className="grid h-[min(86vh,850px)] w-[min(92vw,1000px)] max-w-none grid-rows-[auto_auto_minmax(0,1fr)_auto_auto]">
        <DialogTitle>{t('ui.batchMaskTitle')}</DialogTitle>
        <div className="flex flex-wrap items-center gap-2">
          {window.nais.runtime !== 'browser' && (
            <Button disabled={busy} onClick={() => void suggestAll()}>
              {t('ui.batchMaskSuggest')}
            </Button>
          )}
          {completed > 0 && (
            <span className="text-[12px]">
              {completed} / {rows.length}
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
        <div className="grid min-h-0 grid-cols-[minmax(130px,1fr)_3fr] gap-3">
          <div className="space-y-1 overflow-auto">
            {rows.map((row, i) => (
              <Button
                key={row.target.id}
                variant={i === index ? 'default' : 'ghost'}
                size="sm"
                className="w-full justify-start truncate"
                onClick={() => setIndex(i)}
              >
                {row.target.name}
                {row.state === 'ready'
                  ? ' •'
                  : row.state === 'approved'
                    ? ' ✓'
                    : row.state === 'failed'
                      ? ' !'
                      : ''}
              </Button>
            ))}
          </div>
          <div className="grid min-h-0 place-items-center overflow-hidden rounded bg-surface-2">
            {image && (
              <div className="relative max-w-full">
                <img
                  className="block max-h-[55vh] max-w-full"
                  alt=""
                  src={'data:image/png;base64,' + image}
                />
                {mask && (
                  <div
                    className="pointer-events-none absolute inset-0 bg-teal-400/60"
                    style={{
                      maskImage: 'url(data:image/png;base64,' + mask.maskBase64 + ')',
                      maskSize: '100% 100%',
                      maskMode: 'luminance'
                    }}
                  />
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" disabled={busy || !item?.draft} onClick={() => void approve()}>
            {t('ui.regionAssistApply')}
          </Button>
          <Button variant="ghost" disabled={busy || !item} onClick={() => setEditing(true)}>
            {t('ui.localMaskEdit')}
          </Button>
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
          <Button disabled={busy} onClick={() => void exportAll()}>
            {t('ui.batchMaskExport')}
          </Button>
        </div>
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
              {t('ui.productionExportOutfit')}
              <input
                value={outfit}
                onChange={(event) => setOutfit(event.target.value)}
                className="w-20 rounded border border-line bg-surface-2 px-2 py-1"
              />
            </label>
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
                format === 'mask' ||
                !normalizeOutfitCode(outfit) ||
                (numberMode === 'sequence' && !/^[1-9]\d{0,5}$/.test(startNumber))
              }
              onClick={() => void exportNumbered()}
            >
              {t('ui.productionExportNumbered')}
            </Button>
          </div>
        </div>
        {editing && item && (
          <LocalMaskEditor filePath={item.target.filePath} close={() => setEditing(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}
