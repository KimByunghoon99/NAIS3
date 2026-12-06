import { useEffect, useRef, useState } from 'react'
import { readMaskDraft, type MaskDraft, type MaskFill, type MaskLayer } from '@shared/mask-copy'
import {
  composeMaskDraft,
  maskedPixels,
  openMaskSource,
  regionMaskData,
  renderProductionCopy,
  type MaskSource
} from '../lib/local-mask-files'
import type { ViewTransform } from '../lib/image-viewport'
import { useT } from '../lib/i18n'
import { toast } from '../stores/toast-store'
import { askConfirm, askText } from '../stores/dialog-store'
import { Button } from './ui/button'
import { ZoomableImageStage } from './image-viewport'
import { MaskWorkspace } from './mask-workspace'
import { RegionAssist, type RegionMask } from './region-assist'

export function LocalMaskEditor({
  filePath,
  suggestedMaskBase64,
  onDirtyChange
}: {
  filePath: string
  suggestedMaskBase64?: string
  onDirtyChange?: (dirty: boolean) => void
}): React.JSX.Element {
  const t = useT()
  const [source, setSource] = useState<MaskSource | null>(null)
  const sharedView = useState<ViewTransform | null>(null)
  const [draft, setDraft] = useState<MaskDraft | null>(null)
  const [format, setFormat] = useState<'png' | 'webp'>('webp')
  const [fill, setFill] = useState<MaskFill>('white')
  const [activeLayer, setActiveLayer] = useState<string | null>(null)
  const [workingMask, setWorkingMask] = useState<string>()
  const [assistedMask, setAssistedMask] = useState<string>()
  const layers = draft?.layers ?? []
  const layer = layers.find((item) => item.id === activeLayer)
  const [editing, setEditing] = useState(true)
  const [assisting, setAssisting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [previewReady, setPreviewReady] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)
  const output = useRef<HTMLCanvasElement>(null)
  const unsaved = useRef(false)
  const maskInput = useRef<HTMLInputElement>(null)

  const setDirty = (value: boolean): void => {
    unsaved.current = value
    onDirtyChange?.(value)
  }

  async function clearWorkingMask(): Promise<boolean> {
    if (unsaved.current && !(await askConfirm(t('ui.maskDiscardChanges'), { danger: true })))
      return false
    setWorkingMask(undefined)
    setAssistedMask(undefined)
    setDirty(false)
    return true
  }

  useEffect(() => {
    let current = true
    void openMaskSource(filePath)
      .then(async (item) => {
        const { value } = await window.nais.invoke('settings:get', { key: item.key })
        if (!current) return
        const previous = readMaskDraft(value)
        setSource(item)
        if (previous) {
          const restored = previous.layers ?? [
            {
              id: crypto.randomUUID(),
              name: t('ui.localMaskLayerValue', 1),
              visible: true,
              maskBase64: previous.maskBase64,
              fill: previous.fill
            }
          ]
          setDraft({ ...previous, layers: restored })
          setActiveLayer(restored[0].id)
          setFill(restored[0].fill)
        }
      })
      .catch(() => {
        if (current) toast(t('ui.localMaskOpenFailed'), 'error')
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [filePath, t])

  useEffect(() => {
    if (editing || !source || !draft) return
    const canvas = output.current
    if (!canvas) return
    let current = true
    setPreviewReady(false)
    const { width, height } = source
    void maskedPixels(source, draft)
      .then((result) => {
        if (!current) return
        canvas.width = width
        canvas.height = height
        canvas
          .getContext('2d')
          ?.putImageData(new ImageData(new Uint8ClampedArray(result.pixels), width, height), 0, 0)
        setPreviewReady(result.covered > 0)
      })
      .catch(() => {
        if (current) toast(t('ui.localMaskSaveFailed'), 'error')
      })
    return () => {
      current = false
    }
  }, [editing, source, draft, t])

  const persistLayers = async (next: MaskLayer[]): Promise<boolean> => {
    if (!source) return false
    setBusy(true)
    setPreviewReady(false)
    try {
      const updated = await composeMaskDraft(source.width, source.height, next)
      await window.nais.invoke('settings:set', { key: source.key, value: JSON.stringify(updated) })
      setDraft(updated)
      return true
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  const keepMask = async (maskBase64: string): Promise<void> => {
    const updated = layer
      ? layers.map((item) => (item.id === layer.id ? { ...item, maskBase64, fill } : item))
      : [
          ...layers,
          {
            id: crypto.randomUUID(),
            name: t('ui.localMaskLayerValue', layers.length + 1),
            visible: true,
            maskBase64,
            fill
          }
        ]
    if (!(await persistLayers(updated))) return
    setActiveLayer(layer?.id ?? updated.at(-1)?.id ?? null)
    setWorkingMask(undefined)
    setAssistedMask(undefined)
    setEditing(false)
    setDirty(false)
  }

  const mergeRegion = async (region: RegionMask): Promise<void> => {
    if (!source || source.width !== region.width || source.height !== region.height) {
      toast(t('ui.regionAssistFailed'), 'error')
      return
    }
    try {
      const base = workingMask ?? layer?.maskBase64
      setAssistedMask(await regionMaskData(region, base ? { maskBase64: base, fill } : null))
      setDirty(true)
      setAssisting(false)
    } catch {
      toast(t('ui.regionAssistFailed'), 'error')
    }
  }

  const importMask = async (file: File): Promise<void> => {
    if (!source) return
    setBusy(true)
    try {
      const bitmap = await createImageBitmap(file)
      try {
        if (bitmap.width !== source.width || bitmap.height !== source.height)
          throw new Error('Mask dimensions do not match')
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas unavailable')
        context.fillStyle = 'black'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, 0, 0)
        const image = context.getImageData(0, 0, canvas.width, canvas.height)
        for (let i = 0; i < image.data.length; i += 4) {
          const value = image.data[i] >= 128 ? 255 : 0
          image.data[i] = value
          image.data[i + 1] = value
          image.data[i + 2] = value
        }
        context.putImageData(image, 0, 0)
        await keepMask(canvas.toDataURL('image/png').split(',')[1])
      } finally {
        bitmap.close()
      }
    } catch {
      toast(t('ui.localMaskImportFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const exportMask = async (): Promise<void> => {
    if (!source || !draft) return
    setBusy(true)
    try {
      const result = await window.nais.invoke('images:saveStudioCopy', {
        base64: draft.maskBase64,
        format: 'png',
        purpose: 'masked',
        defaultName:
          source.key.slice('studio_mask:'.length, 'studio_mask:'.length + 16) + '-mask.png'
      })
      if (result.conflict) toast(t('ui.coverFileExists'), 'error')
      else if (result.saved) toast(t('ui.saved'), 'success')
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const saveCopy = async (): Promise<void> => {
    if (!source || !draft || !output.current || !previewReady) return
    setBusy(true)
    try {
      const image = await renderProductionCopy(source, draft, format)
      if (!image) return
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(image)
      })
      const result = await window.nais.invoke('images:saveStudioCopy', {
        base64: data,
        format,
        purpose: 'masked',
        defaultName: 'masked-copy.' + format
      })
      if (result.conflict) toast(t('ui.coverFileExists'), 'error')
      else if (result.saved) {
        await window.nais.invoke('settings:set', {
          key: source.key,
          value: JSON.stringify(draft)
        })
        toast(t('ui.saved'), 'success')
      }
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <>
      <span>{t('ui.localMaskTitle')}</span>
      <Button
        variant="ghost"
        size="sm"
        disabled={!source || busy || assisting}
        onClick={() => maskInput.current?.click()}
      >
        {t('ui.localMaskImport')}
      </Button>
    </>
  )

  const content = (
    <>
      <input
        ref={maskInput}
        type="file"
        accept="image/png"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void importMask(file)
        }}
      />
      {loading ? (
        <p>{t('ui.loading')}</p>
      ) : (
        source &&
        (assisting ? (
          <RegionAssist
            base64={source.base64}
            width={source.width}
            height={source.height}
            sharedView={sharedView}
            cancel={() => setAssisting(false)}
            apply={(region) => void mergeRegion(region)}
          />
        ) : editing ? (
          <MaskWorkspace
            key={activeLayer ?? 'new-layer'}
            imageBase64={source.base64}
            width={source.width}
            height={source.height}
            initialMaskBase64={workingMask ?? layer?.maskBase64}
            assistedMaskBase64={assistedMask}
            suggestedMaskBase64={suggestedMaskBase64}
            previewFill={fill}
            sharedView={sharedView}
            labeledActions
            onAssist={
              window.nais.runtime === 'browser'
                ? undefined
                : (maskBase64) => {
                    setWorkingMask(maskBase64)
                    setAssistedMask(undefined)
                    setAssisting(true)
                  }
            }
            onConfirm={(maskBase64) => void keepMask(maskBase64)}
            onDirtyChange={setDirty}
            onCancel={
              draft
                ? () => {
                    setWorkingMask(undefined)
                    setAssistedMask(undefined)
                    setEditing(false)
                    setDirty(false)
                  }
                : undefined
            }
          />
        ) : (
          <div className="flex min-h-0 flex-col gap-2">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded border border-line bg-surface-2">
              <ZoomableImageStage
                width={source.width}
                height={source.height}
                dragToPan
                sharedView={sharedView}
                frame={
                  <>
                    {showOriginal && (
                      <img
                        src={'data:image/png;base64,' + source.base64}
                        className="absolute inset-0 h-full w-full select-none"
                        draggable={false}
                        alt={t('ui.localMaskOriginal')}
                      />
                    )}
                    <canvas
                      hidden={showOriginal}
                      ref={output}
                      className="absolute inset-0 h-full w-full"
                      aria-label={t('ui.localMaskPreview')}
                    />
                  </>
                }
              />
            </div>
          </div>
        ))
      )}
    </>
  )

  const layerControls = (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <label className="flex items-center gap-1.5 text-[12px]">
        {t('ui.localMaskFill')}
        <select
          value={fill}
          disabled={busy || assisting}
          onChange={(event) => {
            const color = event.target.value as MaskFill
            if (!layer) {
              setFill(color)
              return
            }
            void persistLayers(
              layers.map((item) => (item.id === activeLayer ? { ...item, fill: color } : item))
            ).then((saved) => {
              if (saved) setFill(color)
            })
          }}
          className="rounded border border-line bg-surface-2 p-1"
        >
          <option value="white">{t('ui.localMaskWhite')}</option>
          <option value="black">{t('ui.localMaskBlack')}</option>
        </select>
      </label>
      <select
        aria-label={t('ui.localMaskLayers')}
        value={activeLayer ?? ''}
        disabled={busy || assisting || !layers.length}
        onChange={(event) => {
          const selected = layers.find((item) => item.id === event.target.value)
          if (selected && selected.id !== activeLayer)
            void clearWorkingMask().then((ok) => {
              if (!ok) return
              setActiveLayer(selected.id)
              setFill(selected.fill)
            })
        }}
        className="rounded border border-line bg-surface-2 p-1"
      >
        {!activeLayer && <option value="">{t('ui.localMaskLayers')}</option>}
        {layers.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      <Button
        variant="ghost"
        disabled={busy || assisting || !layer || layers.length >= 12}
        onClick={() =>
          void clearWorkingMask().then((ok) => {
            if (!ok) return
            setActiveLayer(null)
            setFill('white')
            setEditing(true)
          })
        }
      >
        {t('ui.localMaskAddLayer')}
      </Button>
      <Button
        variant="ghost"
        disabled={busy || assisting || !layer}
        onClick={() => {
          void persistLayers(
            layers.map((item) =>
              item.id === activeLayer ? { ...item, visible: !item.visible } : item
            )
          )
        }}
      >
        {t(layer?.visible ? 'ui.localMaskHideLayer' : 'ui.localMaskShowLayer')}
      </Button>
      <Button
        variant="ghost"
        disabled={busy || assisting || !layer}
        onClick={() => {
          if (!layer) return
          void askText(t('ui.localMaskRenameLayer'), layer.name).then((name) => {
            if (name?.trim())
              void persistLayers(
                layers.map((item) => (item.id === layer.id ? { ...item, name: name.trim() } : item))
              )
          })
        }}
      >
        {t('ui.localMaskRenameLayer')}
      </Button>
      <Button
        variant="ghost"
        disabled={busy || assisting || editing || !layer || layers.length < 2}
        onClick={() => {
          if (!layer) return
          void askConfirm(t('ui.localMaskDeleteLayer'), { danger: true }).then(
            async (confirmed) => {
              if (!confirmed) return
              const next = layers.filter((item) => item.id !== layer.id)
              if (await persistLayers(next)) {
                setActiveLayer(next[0].id)
                setFill(next[0].fill)
              }
            }
          )
        }}
      >
        {t('ui.localMaskDeleteLayer')}
      </Button>
      <Button
        variant="ghost"
        disabled={editing || assisting}
        aria-pressed={showOriginal}
        onClick={() => setShowOriginal((value) => !value)}
      >
        {t('ui.localMaskOriginal')}
      </Button>
      <Button
        variant="ghost"
        disabled={assisting || busy || (editing && !draft)}
        onClick={() => {
          if (!editing) setEditing(true)
          else
            void clearWorkingMask().then((ok) => {
              if (ok) setEditing(false)
            })
        }}
      >
        {t(editing ? 'ui.localMaskPreview' : 'ui.localMaskEdit')}
      </Button>
      <Button variant="ghost" disabled={!previewReady || busy} onClick={() => void exportMask()}>
        {t('ui.localMaskExport')}
      </Button>
      <select
        aria-label={t('ui.localMaskFormat')}
        value={format}
        onChange={(event) => setFormat(event.target.value as 'png' | 'webp')}
        className="rounded border border-line bg-surface-2 p-1"
      >
        <option value="webp">WebP</option>
        <option value="png">PNG</option>
      </select>
      <Button disabled={!previewReady || busy} onClick={() => void saveCopy()}>
        {t('ui.localMaskSaveCopy')}
      </Button>
    </div>
  )

  return (
    <section className="grid min-h-0 min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto] gap-2">
      <div className="flex items-center justify-between gap-2 text-[13px] font-medium">
        {header}
      </div>
      {content}
      {source && layerControls}
    </section>
  )
}
