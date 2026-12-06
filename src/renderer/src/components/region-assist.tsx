import { useEffect, useRef, useState } from 'react'
import { useT } from '../lib/i18n'
import { toast } from '../stores/toast-store'
import {
  inferRegionPreference,
  readRegionExamples,
  rememberRegionExample,
  validRegionFeatures,
  type RegionExample,
  type RegionPreference
} from '@shared/region-preferences'
import { Button } from './ui/button'
import { useImageViewport, type SharedImageView } from '../lib/image-viewport'
import { ZoomControls } from './image-viewport'

import {
  createRegionClient,
  preferenceKey,
  type Device,
  type Point,
  type RegionMask,
  type Suggestion
} from '../lib/region-client'
export type { RegionMask } from '../lib/region-client'

export function RegionAssist({
  base64,
  width,
  height,
  sharedView,
  cancel,
  apply
}: {
  base64: string
  width: number
  height: number
  sharedView?: SharedImageView
  cancel: () => void
  apply: (mask: RegionMask) => void
}): React.JSX.Element {
  const t = useT()
  const viewport = useImageViewport(width, height, 16, true, sharedView)
  const client = useRef<ReturnType<typeof createRegionClient> | null>(null)
  const live = useRef(false)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [points, setPoints] = useState<Point[]>([])
  const [candidate, setCandidate] = useState(-1)
  const pointHistory = useRef<{ frames: Point[][]; cursor: number }>({ frames: [[]], cursor: 0 })
  const recordPoints = (next: Point[]): void => {
    const { frames, cursor } = pointHistory.current
    pointHistory.current = { frames: [...frames.slice(0, cursor + 1), next], cursor: cursor + 1 }
    setPoints(next)
  }
  const [result, setResult] = useState<Suggestion | null>(null)
  const [device, setDevice] = useState<Device | null>(null)
  const [busy, setBusy] = useState(false)
  const [examples, setExamples] = useState<RegionExample[] | null>(null)
  const [saving, setSaving] = useState(false)
  const preference =
    result && examples && validRegionFeatures(result.features)
      ? inferRegionPreference(result.features, examples)
      : null

  useEffect(() => {
    let active = true
    void window.nais
      .invoke('settings:get', { key: preferenceKey })
      .then(({ value }) => {
        if (active) setExamples(readRegionExamples(JSON.parse(value ?? 'null')))
      })
      .catch(() => {
        if (active) setExamples([])
      })
    return () => {
      active = false
    }
  }, [])

  const saveExamples = async (next: RegionExample[]): Promise<void> => {
    setSaving(true)
    try {
      await window.nais.invoke('settings:set', { key: preferenceKey, value: JSON.stringify(next) })
      if (live.current) setExamples(next)
    } catch {
      if (live.current) toast(t('ui.regionExamplesFailed'), 'error')
    } finally {
      if (live.current) setSaving(false)
    }
  }

  const teach = (label: RegionPreference): void => {
    if (!result || !examples || !validRegionFeatures(result.features)) return
    void saveExamples(rememberRegionExample(examples, { label, features: result.features }))
  }

  useEffect(() => {
    live.current = true
    client.current = createRegionClient()
    return () => {
      live.current = false
      client.current?.close()
      client.current = null
    }
  }, [])

  useEffect(() => {
    if (!overlay.current || !result) return
    const canvas = overlay.current
    canvas.width = result.width
    canvas.height = result.height
    const context = canvas.getContext('2d')
    const pixels = context?.createImageData(result.width, result.height)
    if (!context || !pixels) return
    for (let i = 0; i < result.data.length; i++) {
      if (!result.data[i]) continue
      pixels.data.set([64, 232, 198, 140], i * 4)
    }
    context.putImageData(pixels, 0, 0)
  }, [result])

  const canSearch =
    !!examples &&
    ['cover', 'keep'].every(
      (label) => examples.filter((example) => example.label === label).length >= 2
    )

  const suggest = async (
    automatic = false,
    selected = points,
    option = candidate
  ): Promise<void> => {
    if (automatic ? !canSearch : !selected.some((point) => point.include)) {
      setResult(null)
      return
    }
    setBusy(true)
    if (automatic) setResult(null)
    try {
      if (!client.current) return
      const response = await client.current.suggest(
        base64,
        selected,
        automatic ? (examples ?? []) : undefined,
        option < 0 ? undefined : option
      )
      if (!live.current) return
      if (automatic && !response.mask.data.some(Boolean)) toast(t('ui.regionSearchEmpty'), 'info')
      else setResult(response.mask)
      setDevice(response.device)
    } catch {
      if (live.current) toast(t('ui.regionAssistFailed'), 'error')
    } finally {
      if (live.current) setBusy(false)
    }
  }

  const historyShortcut = useRef<(event: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    historyShortcut.current = (event) => {
      if (
        busy ||
        event.defaultPrevented ||
        !(event.ctrlKey || event.metaKey) ||
        !['KeyZ', 'KeyY'].includes(event.code)
      )
        return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable]')) return
      event.preventDefault()
      const history = pointHistory.current
      const delta = event.code === 'KeyY' || event.shiftKey ? 1 : -1
      const cursor = history.cursor + delta
      if (!history.frames[cursor]) return
      history.cursor = cursor
      const next = history.frames[cursor]
      setPoints(next)
      void suggest(false, next)
    }
  })
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => historyShortcut.current(event)
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <p className="text-[12px] text-muted">{t('ui.regionAssistInstructions')}</p>
      <div
        ref={viewport.viewportRef}
        className="relative min-h-0 flex-1 overflow-hidden rounded border border-line bg-surface-2"
      >
        <button
          type="button"
          aria-label={t('ui.regionAssistPoints')}
          style={viewport.frameStyle}
          className={
            viewport.panning
              ? 'absolute cursor-grabbing touch-none'
              : 'absolute cursor-crosshair touch-none'
          }
          onPointerDown={(event) => {
            if (viewport.beginPan(event) || busy || event.button !== 0) return
            const rect = event.currentTarget.getBoundingClientRect()
            const point = {
              x: (event.clientX - rect.left) / rect.width,
              y: (event.clientY - rect.top) / rect.height,
              include: !event.shiftKey
            }
            const next = [...points.slice(-7), point]
            recordPoints(next)
            void suggest(false, next)
          }}
          onPointerMove={viewport.movePan}
          onPointerUp={viewport.endPan}
          onPointerCancel={viewport.endPan}
        >
          <img
            className="pointer-events-none block h-full w-full select-none"
            draggable={false}
            alt=""
            src={'data:image/png;base64,' + base64}
          />
          {result && (
            <canvas ref={overlay} className="pointer-events-none absolute inset-0 h-full w-full" />
          )}
          {points.map((point, index) => (
            <span
              key={index}
              aria-hidden
              className="pointer-events-none absolute -ml-1.5 -mt-1.5 size-3 rounded-full border-2 border-white"
              style={{
                left: point.x * 100 + '%',
                top: point.y * 100 + '%',
                background: point.include ? '#23a887' : '#d84659'
              }}
            />
          ))}
        </button>
        <ZoomControls
          className="absolute right-3 top-3 z-20"
          label={viewport.zoomLabel}
          onZoomOut={viewport.zoomOut}
          onReset={viewport.resetView}
          onZoomIn={viewport.zoomIn}
        />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          {t('ui.cancel')}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            recordPoints([])
            setResult(null)
          }}
        >
          {t('ui.clear')}
        </Button>
        <Button
          disabled={busy || !points.some((point) => point.include)}
          onClick={() => void suggest()}
        >
          {t(busy ? 'ui.regionAssistRunning' : 'ui.regionAssistRun')}
        </Button>
        <select
          className="rounded border border-line bg-surface-2 p-1 text-[12px]"
          aria-label={t('ui.regionCandidateValue', '')}
          value={candidate}
          disabled={busy}
          onChange={(event) => {
            const option = Number(event.target.value)
            setCandidate(option)
            void suggest(false, points, option)
          }}
        >
          <option value={-1}>{t('ui.regionCandidateAuto')}</option>
          {[0, 1, 2].map((option) => (
            <option key={option} value={option}>
              {t('ui.regionCandidateValue', option + 1)}
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          disabled={busy || saving || !canSearch}
          onClick={() => void suggest(true)}
        >
          {t('ui.regionSearch')}
        </Button>
        <Button
          variant="ghost"
          disabled={busy || !result}
          onClick={() => {
            if (result) apply(result)
          }}
        >
          {t('ui.regionAssistApply')}
        </Button>
        {result && examples && validRegionFeatures(result.features) && (
          <>
            <Button variant="ghost" disabled={saving} onClick={() => teach('cover')}>
              {t('ui.regionTeachCover')}
            </Button>
            <Button variant="ghost" disabled={saving} onClick={() => teach('keep')}>
              {t('ui.regionTeachKeep')}
            </Button>
          </>
        )}
        {examples && examples.length > 0 && (
          <Button variant="ghost" disabled={saving} onClick={() => void saveExamples([])}>
            {t('ui.regionResetExamples', examples.length)}
          </Button>
        )}
        {preference && (
          <span className="text-[12px] text-muted">
            {t(preference === 'cover' ? 'ui.regionPrefersCover' : 'ui.regionPrefersKeep')}
          </span>
        )}
        {result && device && (
          <span className="text-[12px] text-muted">{device === 'webgpu' ? 'WebGPU' : 'CPU'}</span>
        )}
      </div>
    </div>
  )
}
