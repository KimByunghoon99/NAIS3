import { useEffect, useRef, useState } from 'react'
import { applyBinaryMask, readMaskDraft, type MaskDraft, type MaskFill } from '@shared/mask-copy'
import { validCoverSize } from '@shared/cover-layout'
import { decodeImageBase64, base64ToBytes } from '../lib/decode-image'
import { useT } from '../lib/i18n'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { MaskWorkspace } from './mask-workspace'
import { RegionAssist, type RegionMask } from './region-assist'

interface MaskSource {
  base64: string
  width: number
  height: number
  key: string
}

async function openSource(path: string): Promise<MaskSource> {
  const source = await window.nais.invoke('images:readForSource', { filePath: path })
  if ('error' in source) throw new Error(source.error)
  if (!validCoverSize(source.width, source.height)) throw new Error('Unsupported image size')
  const fingerprint = await crypto.subtle.digest('SHA-256', base64ToBytes(source.base64))
  const key =
    'studio_mask:' +
    [...new Uint8Array(fingerprint)].map((digit) => digit.toString(16).padStart(2, '0')).join('')
  return { ...source, key }
}

export function LocalMaskEditor({
  filePath,
  close
}: {
  filePath: string
  close: () => void
}): React.JSX.Element {
  const t = useT()
  const [source, setSource] = useState<MaskSource | null>(null)
  const [draft, setDraft] = useState<MaskDraft | null>(null)
  const [fill, setFill] = useState<MaskFill>('white')
  const [editing, setEditing] = useState(true)
  const [assisting, setAssisting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [previewReady, setPreviewReady] = useState(false)
  const output = useRef<HTMLCanvasElement>(null)
  const maskInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let current = true
    void openSource(filePath)
      .then(async (item) => {
        const { value } = await window.nais.invoke('settings:get', { key: item.key })
        if (!current) return
        const previous = readMaskDraft(value)
        setSource(item)
        setDraft(previous)
        if (previous) setFill(previous.fill)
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
    void Promise.all([
      decodeImageBase64(source.base64, width, height),
      decodeImageBase64(draft.maskBase64, width, height)
    ])
      .then(([image, mask]) => {
        if (!current) return
        const result = applyBinaryMask(image.data, mask.data, fill)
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
  }, [editing, source, draft, fill, t])

  const keepMask = async (maskBase64: string): Promise<void> => {
    if (!source) return
    const next = { maskBase64, fill }
    setDraft(next)
    setEditing(false)
    try {
      await window.nais.invoke('settings:set', { key: source.key, value: JSON.stringify(next) })
    } catch {
      toast(t('ui.localMaskSaveFailed'), 'error')
    }
  }

  const mergeRegion = async (region: RegionMask): Promise<void> => {
    if (!source || source.width !== region.width || source.height !== region.height) {
      toast(t('ui.regionAssistFailed'), 'error')
      return
    }
    try {
      const canvas = document.createElement('canvas')
      canvas.width = region.width
      canvas.height = region.height
      const context = canvas.getContext('2d')!
      const overlay = context.createImageData(region.width, region.height)
      const previous = draft
        ? await decodeImageBase64(draft.maskBase64, region.width, region.height)
        : null
      for (let index = 0; index < region.data.length; index++) {
        const i = index * 4
        const on = region.data[index] || (previous?.data[i] ?? 0) >= 128
        const value = on ? 255 : 0
        overlay.data[i] = value
        overlay.data[i + 1] = value
        overlay.data[i + 2] = value
        overlay.data[i + 3] = 255
      }
      context.putImageData(overlay, 0, 0)
      setDraft({ maskBase64: canvas.toDataURL('image/png').split(',')[1], fill })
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
        defaultName: source.key.slice('studio_mask:'.length, 'studio_mask:'.length + 16) + '-mask.png'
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
      const data = output.current.toDataURL('image/png')
      const result = await window.nais.invoke('images:saveStudioCopy', {
        base64: data,
        format: 'png',
        purpose: 'masked',
        defaultName: 'masked-copy.png'
      })
      if (result.conflict) toast(t('ui.coverFileExists'), 'error')
      else if (result.saved) {
        await window.nais.invoke('settings:set', {
          key: source.key,
          value: JSON.stringify({ ...draft, fill })
        })
        toast(t('ui.saved'), 'success')
      }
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
        if (!open && !busy) close()
      }}
    >
      <DialogContent className="grid h-[min(92vh,940px)] w-[min(95vw,1180px)] max-w-none grid-rows-[auto_minmax(0,1fr)]">
        <DialogTitle className="flex items-center justify-between gap-2 pr-8">
          {t('ui.localMaskTitle')}
          <Button
            variant="ghost"
            size="sm"
            disabled={!source || busy || assisting}
            onClick={() => maskInput.current?.click()}
          >
            {t('ui.localMaskImport')}
          </Button>
        </DialogTitle>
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
              cancel={() => setAssisting(false)}
              apply={(region) => void mergeRegion(region)}
            />
          ) : editing ? (
            <MaskWorkspace
              imageBase64={source.base64}
              width={source.width}
              height={source.height}
              initialMaskBase64={draft?.maskBase64}
              onAssist={
                window.nais.runtime === 'browser'
                  ? undefined
                  : (maskBase64) => {
                      setDraft({ maskBase64, fill })
                      setAssisting(true)
                    }
              }
              onConfirm={(maskBase64) => void keepMask(maskBase64)}
              onCancel={draft ? () => setEditing(false) : close}
            />
          ) : (
            <div className="flex min-h-0 flex-col gap-2">
              <div className="grid min-h-0 flex-1 place-items-center overflow-hidden rounded border border-line bg-surface-2">
                <canvas
                  ref={output}
                  className="max-h-full max-w-full object-contain"
                  aria-label={t('ui.localMaskPreview')}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[12px]">
                  {t('ui.localMaskFill')}
                  <select
                    value={fill}
                    onChange={(event) => setFill(event.target.value as MaskFill)}
                    className="rounded border border-line bg-surface-2 p-1"
                  >
                    <option value="white">{t('ui.localMaskWhite')}</option>
                    <option value="black">{t('ui.localMaskBlack')}</option>
                  </select>
                </label>
                <Button variant="ghost" onClick={() => setEditing(true)}>
                  {t('ui.localMaskEdit')}
                </Button>
                <Button variant="ghost" disabled={!previewReady || busy} onClick={() => void exportMask()}>
                  {t('ui.localMaskExport')}
                </Button>
                <Button disabled={!previewReady || busy} onClick={() => void saveCopy()}>
                  {t('ui.localMaskSaveCopy')}
                </Button>
              </div>
            </div>
          ))
        )}
      </DialogContent>
    </Dialog>
  )
}
