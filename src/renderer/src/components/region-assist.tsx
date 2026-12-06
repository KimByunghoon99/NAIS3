import { useEffect, useRef, useState } from 'react'
import { useT } from '../lib/i18n'
import { toast } from '../stores/toast-store'
import {
  inferRegionPreference, readRegionExamples, rememberRegionExample, validRegionFeatures,
  type RegionExample, type RegionPreference
} from '@shared/region-preferences'
import { Button } from './ui/button'

type Device = 'webgpu' | 'wasm'
type Point = { x: number; y: number; include: boolean }
export type RegionMask = { width: number; height: number; data: Uint8Array<ArrayBuffer> }
type Suggestion = RegionMask & { features: number[] }
const preferenceKey = 'region-assist.examples.v1'
type WorkerAnswer = ({ ok: true } & Suggestion) | { ok: false }

export function RegionAssist({
  base64,
  cancel,
  apply
}: {
  base64: string
  cancel: () => void
  apply: (mask: RegionMask) => void
}): React.JSX.Element {
  const t = useT()
  const worker = useRef<Worker | null>(null)
  const live = useRef(false)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [points, setPoints] = useState<Point[]>([])
  const [result, setResult] = useState<Suggestion | null>(null)
  const [device, setDevice] = useState<Device | null>(null)
  const [busy, setBusy] = useState(false)
  const [examples, setExamples] = useState<RegionExample[] | null>(null)
  const [saving, setSaving] = useState(false)
  const preference = result && examples && validRegionFeatures(result.features)
    ? inferRegionPreference(result.features, examples)
    : null

  useEffect(() => {
    let active = true
    void window.nais.invoke('settings:get', { key: preferenceKey }).then(({ value }) => {
      if (active) setExamples(readRegionExamples(JSON.parse(value ?? 'null')))
    }).catch(() => {
      if (active) setExamples([])
    })
    return () => { active = false }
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
    return () => {
      live.current = false
      worker.current?.terminate()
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

  const canSearch = !!examples && ['cover', 'keep'].every((label) =>
    examples.filter((example) => example.label === label).length >= 2
  )

  const run = async (target: Device, automatic: boolean): Promise<Suggestion> => {
    await window.nais.invoke('models:prepareRegion', { device: target })
    if (!live.current) throw new Error('Region editor closed')
    worker.current ??= new Worker(new URL('../lib/region-assist.worker.ts', import.meta.url), {
      type: 'module'
    })
    const instance = worker.current
    return new Promise<Suggestion>((resolve, reject) => {
      const timer = setTimeout(() => {
        instance.terminate()
        if (worker.current === instance) worker.current = null
        reject(new Error('Region inference timed out'))
      }, 60000)
      instance.onmessage = (event: MessageEvent<WorkerAnswer>) => {
        clearTimeout(timer)
        if (event.data.ok) resolve(event.data)
        else reject(new Error('Region inference failed'))
      }
      instance.onerror = () => {
        clearTimeout(timer)
        instance.terminate()
        if (worker.current === instance) worker.current = null
        reject(new Error('Region inference worker failed'))
      }
      instance.postMessage({ device: target, base64, points, examples: automatic ? examples : undefined })
    })
  }

  const suggest = async (automatic = false): Promise<void> => {
    if (automatic ? !canSearch : !points.some((point) => point.include)) return
    setBusy(true)
    setResult(null)
    try {
      if ('gpu' in navigator) {
        try {
          const mask = await run('webgpu', automatic)
          if (live.current) {
            if (automatic && !mask.data.some(Boolean)) toast(t('ui.regionSearchEmpty'), 'info')
            else setResult(mask)
            setDevice('webgpu')
          }
          return
        } catch {
          if (!live.current) return
        }
      }
      const mask = await run('wasm', automatic)
      if (live.current) {
        if (automatic && !mask.data.some(Boolean)) toast(t('ui.regionSearchEmpty'), 'info')
        else setResult(mask)
        setDevice('wasm')
      }
    } catch {
      if (live.current) toast(t('ui.regionAssistFailed'), 'error')
    } finally {
      if (live.current) setBusy(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <p className="text-[12px] text-muted">{t('ui.regionAssistInstructions')}</p>
      <div className="grid min-h-0 flex-1 place-items-center overflow-auto rounded border border-line bg-surface-2">
        <button
          type="button"
          aria-label={t('ui.regionAssistPoints')}
          disabled={busy}
          className="relative block max-w-full cursor-crosshair p-0"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const point = {
              x: (event.clientX - rect.left) / rect.width,
              y: (event.clientY - rect.top) / rect.height,
              include: !event.shiftKey
            }
            setPoints((current) =>
              current.length >= 8 ? [...current.slice(1), point] : [...current, point]
            )
            setResult(null)
          }}
        >
          <img
            className="block max-h-[62vh] max-w-full object-contain"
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
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button variant="ghost" disabled={busy} onClick={cancel}>
          {t('ui.cancel')}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setPoints([])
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
        <Button variant="ghost" disabled={busy || saving || !canSearch} onClick={() => void suggest(true)}>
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
        {preference && <span className="text-[12px] text-muted">
          {t(preference === 'cover' ? 'ui.regionPrefersCover' : 'ui.regionPrefersKeep')}
        </span>}
        {result && device && (
          <span className="text-[12px] text-muted">{device === 'webgpu' ? 'WebGPU' : 'CPU'}</span>
        )}
      </div>
    </div>
  )
}
