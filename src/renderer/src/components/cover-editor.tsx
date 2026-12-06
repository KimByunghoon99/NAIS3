import { useEffect, useRef, useState } from 'react'
import {
  COVER_SIZES_SETTING,
  MAX_COVER_SIDE,
  coverCrop,
  coverLogoRect,
  readCoverSizes,
  validCoverSize,
  type CoverFormat,
  type CoverSize,
  type CoverSizePreset
} from '@shared/cover-layout'
import { useT } from '../lib/i18n'
import { askText } from '../stores/dialog-store'
import { toast } from '../stores/toast-store'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface Layout {
  focusX: number
  focusY: number
  logoScale: number
  logoX: number
  logoY: number
}

function drawCover(
  canvas: HTMLCanvasElement,
  source: ImageBitmap,
  logo: ImageBitmap | null,
  layout: Layout,
  size: CoverSize
): void {
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  const crop = coverCrop(source, size, layout.focusX, layout.focusY)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height)
  if (logo) {
    const box = coverLogoRect(size, logo, layout.logoScale, layout.logoX, layout.logoY)
    context.drawImage(logo, box.x, box.y, box.width, box.height)
  }
}

async function decodeBase64(base64: string): Promise<ImageBitmap> {
  const bytes = new Uint8Array(
    Array.from(atob(base64.replace(/^data:[^,]+,/, '')), (char) => char.charCodeAt(0))
  )
  return createImageBitmap(new Blob([bytes]))
}

export function CoverEditor({
  filePath,
  close
}: {
  filePath: string
  close: () => void
}): React.JSX.Element {
  const t = useT()
  const [source, setSource] = useState<ImageBitmap | null>(null)
  const [logo, setLogo] = useState<ImageBitmap | null>(null)
  const [sizes, setSizes] = useState<CoverSizePreset[]>([])
  const [platform, setPlatform] = useState('')
  const [width, setWidth] = useState('1024')
  const [height, setHeight] = useState('1536')
  const [format, setFormat] = useState<CoverFormat>('webp')
  const [layout, setLayout] = useState<Layout>({
    focusX: 0.5,
    focusY: 0.5,
    logoScale: 0.35,
    logoX: 0.5,
    logoY: 0.92
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [sizesReady, setSizesReady] = useState(false)
  const preview = useRef<HTMLCanvasElement>(null)
  const platforms = [...new Set(sizes.flatMap((size) => size.platform ? [size.platform] : []))]
  const valid = validCoverSize(Number(width), Number(height))

  useEffect(() => {
    let live = true
    void window.nais
      .invoke('images:readForSource', { filePath })
      .then(async (result) => {
        if ('error' in result) throw new Error(result.error)
        const bitmap = await decodeBase64(result.base64)
        if (live) setSource(bitmap)
        else bitmap.close()
      })
      .catch(() => {
        if (live) toast(t('ui.coverLoadFailed'), 'error')
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [filePath, t])

  useEffect(() => {
    let live = true
    void window.nais
      .invoke('settings:get', { key: COVER_SIZES_SETTING })
      .then(({ value }) => {
        if (!live) return
        setSizes(readCoverSizes(value))
        setSizesReady(true)
      })
      .catch(() => {
        if (live) toast(t('ui.coverLoadFailed'), 'error')
      })
    return () => {
      live = false
    }
  }, [t])

  useEffect(() => () => source?.close(), [source])
  useEffect(() => () => logo?.close(), [logo])

  useEffect(() => {
    if (!preview.current || !source || !valid) return
    const scale = Math.min(1, 760 / Math.max(Number(width), Number(height)))
    drawCover(preview.current, source, logo, layout, {
      width: Math.max(1, Math.round(Number(width) * scale)),
      height: Math.max(1, Math.round(Number(height) * scale))
    })
  }, [source, logo, layout, width, height, valid])

  const setSize = (size: CoverSize): void => {
    setWidth(String(size.width))
    setHeight(String(size.height))
  }

  const saveSize = async (): Promise<void> => {
    const name = await askText(t('ui.coverSizeName'), '')
    if (!name?.trim() || !valid) return
    const destination = await askText(t('ui.coverPlatformName'), platform)
    if (destination == null) return
    const group = destination.trim() || undefined
    try {
      const next = [
        ...sizes.filter((item) => item.name !== name.trim() || item.platform !== group),
        { id: crypto.randomUUID(), name: name.trim(), platform: group, width: Number(width), height: Number(height) }
      ]
      await window.nais.invoke('settings:set', {
        key: COVER_SIZES_SETTING,
        value: JSON.stringify(next)
      })
      setSizes(next)
      setPlatform(group ?? '')
    } catch {
      toast(t('ui.coverSaveFailed'), 'error')
    }
  }

  const loadFile = async (file: File | undefined, isLogo: boolean): Promise<void> => {
    if (!file) return
    try {
      const bitmap = await createImageBitmap(file)
      if (isLogo) setLogo(bitmap)
      else setSource(bitmap)
    } catch {
      toast(t('ui.coverLoadFailed'), 'error')
    }
  }

  const save = async (): Promise<void> => {
    if (!valid || !source) return
    setSaving(true)
    try {
      const canvas = document.createElement('canvas')
      drawCover(canvas, source, logo, layout, { width: Number(width), height: Number(height) })
      const base64 = canvas.toDataURL('image/' + format, 0.92)
      if (!base64.startsWith('data:image/' + format + ';')) throw new Error('Encoding unavailable')
      const result = await window.nais.invoke('images:saveStudioCopy', {
        purpose: 'cover',
        base64,
        format,
        defaultName: 'cover-' + width + 'x' + height + '.' + format
      })
      if (result.conflict) toast(t('ui.coverFileExists'), 'error')
      else if (result.saved) toast(t('ui.saved'), 'success')
    } catch {
      toast(t('ui.coverSaveFailed'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const slider = (key: keyof Layout, label: string, min = 0): React.JSX.Element => (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={100}
        value={Math.round(layout[key] * 100)}
        onChange={(event) =>
          setLayout((state) => ({ ...state, [key]: Number(event.target.value) / 100 }))
        }
      />
    </label>
  )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="w-[min(94vw,980px)] max-w-none max-h-[90vh] overflow-auto">
        <DialogTitle>{t('ui.coverEditor')}</DialogTitle>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="grid min-h-44 place-items-center rounded border border-line bg-surface-2 p-2">
            {loading ? (
              <span>{t('ui.loading')}</span>
            ) : (
              source && (
                <canvas
                  ref={preview}
                  aria-label={t('ui.coverPreview')}
                  className="max-h-[62vh] max-w-full object-contain"
                />
              )
            )}
          </div>
          <div className="space-y-3 text-[12px]">
            <label className="block space-y-1">
              <span>{t('ui.coverSource')}</span>
              <input
                type="file"
                accept="image/*"
                disabled={loading}
                onChange={(event) => void loadFile(event.target.files?.[0], false)}
              />
            </label>
            <div className="flex flex-wrap gap-1">
              {[
                { width: 1024, height: 1024 },
                { width: 1024, height: 1536 },
                { width: 1280, height: 720 }
              ].map((size) => (
                <Button
                  key={size.width + 'x' + size.height}
                  size="sm"
                  variant="ghost"
                  onClick={() => setSize(size)}
                >
                  {size.width} × {size.height}
                </Button>
              ))}
              {platforms.length > 0 && (
                <select
                  aria-label={t('ui.coverPlatformName')}
                  className="rounded border border-line bg-surface-2 px-2 text-[12px]"
                  value={platform}
                  onChange={(event) => setPlatform(event.target.value)}
                >
                  <option value="">{t('ui.coverAllPlatforms')}</option>
                  {platforms.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              )}
              {sizes.filter((size) => !platform || size.platform === platform).map((size) => (
                <Button key={size.id} size="sm" variant="ghost" onClick={() => setSize(size)}>
                  {!platform && size.platform ? size.platform + ' · ' : ''}{size.name}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <label>
                {t('ui.coverWidth')}
                <input
                  className="w-full rounded border border-line bg-surface-2 p-1"
                  type="number"
                  min={64}
                  max={MAX_COVER_SIDE}
                  value={width}
                  onChange={(event) => setWidth(event.target.value)}
                />
              </label>
              <label>
                {t('ui.coverHeight')}
                <input
                  className="w-full rounded border border-line bg-surface-2 p-1"
                  type="number"
                  min={64}
                  max={MAX_COVER_SIDE}
                  value={height}
                  onChange={(event) => setHeight(event.target.value)}
                />
              </label>
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={!valid || !sizesReady}
              onClick={() => void saveSize()}
            >
              {t('ui.coverSaveSize')}
            </Button>
            {slider('focusX', t('ui.coverFocusX'))}
            {slider('focusY', t('ui.coverFocusY'))}
            <label className="block space-y-1">
              <span>{t('ui.coverLogo')}</span>
              <input
                type="file"
                accept="image/png,image/webp"
                onChange={(event) => void loadFile(event.target.files?.[0], true)}
              />
            </label>
            {logo && (
              <>
                {slider('logoScale', t('ui.coverLogoScale'), 5)}
                {slider('logoX', t('ui.coverLogoX'))}
                {slider('logoY', t('ui.coverLogoY'))}
                <Button size="sm" variant="ghost" onClick={() => setLogo(null)}>
                  {t('ui.coverRemoveLogo')}
                </Button>
              </>
            )}
            <label className="flex items-center gap-2">
              {t('ui.coverFormat')}
              <select
                value={format}
                onChange={(event) => setFormat(event.target.value as CoverFormat)}
                className="rounded border border-line bg-surface-2 p-1"
              >
                <option value="webp">WebP</option>
                <option value="png">PNG</option>
              </select>
            </label>
            <Button disabled={!valid || !source || saving} onClick={() => void save()}>
              {t('ui.coverSave')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
