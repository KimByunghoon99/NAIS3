import { GripHorizontal } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import { useT } from '../lib/i18n'
import type { Point } from '../lib/mask-geometry'

const key = 'mask_toolbar_position'
const initial: Point = { x: 0.5, y: 1 }
const clamp = (value: number): number => Math.max(0, Math.min(1, value))

function loadPosition(): Point {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    return value && Number.isFinite(value.x) && Number.isFinite(value.y)
      ? { x: clamp(value.x), y: clamp(value.y) }
      : initial
  } catch {
    return initial
  }
}

export function MaskToolbar({ children }: { children: React.ReactNode }): React.JSX.Element {
  const t = useT()
  const [position, setPosition] = useState(loadPosition)
  const bounds = useRef<HTMLDivElement>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const latest = useRef(position)
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null)

  function relocate(point: Point, persist = false): void {
    latest.current = { x: clamp(point.x), y: clamp(point.y) }
    setPosition(latest.current)
    if (persist) localStorage.setItem(key, JSON.stringify(latest.current))
  }

  function start(event: PointerEvent<HTMLButtonElement>): void {
    if (event.button !== 0 || !toolbar.current) return
    const rect = toolbar.current.getBoundingClientRect()
    drag.current = {
      pointer: event.pointerId,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function move(event: PointerEvent<HTMLButtonElement>): void {
    const origin = drag.current
    if (origin?.pointer !== event.pointerId || !bounds.current || !toolbar.current) return
    const area = bounds.current.getBoundingClientRect()
    const size = toolbar.current.getBoundingClientRect()
    relocate({
      x:
        area.width > size.width
          ? (event.clientX - area.left - origin.x) / (area.width - size.width)
          : latest.current.x,
      y:
        area.height > size.height
          ? (event.clientY - area.top - origin.y) / (area.height - size.height)
          : latest.current.y
    })
  }

  function finish(event: PointerEvent<HTMLButtonElement>): void {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    relocate(latest.current, true)
  }

  return (
    <div ref={bounds} className="pointer-events-none absolute inset-4 z-30">
      <div
        ref={toolbar}
        role="toolbar"
        aria-label={t('ui.maskToolbar')}
        className="pointer-events-auto absolute flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface/95 p-1.5 shadow-xl backdrop-blur no-scrollbar"
        style={{
          left: position.x * 100 + '%',
          top: position.y * 100 + '%',
          transform: 'translate(' + -position.x * 100 + '%, ' + -position.y * 100 + '%)'
        }}
      >
        <button
          type="button"
          className="grid h-8 w-6 shrink-0 cursor-grab touch-none place-items-center rounded text-muted hover:bg-surface-2 active:cursor-grabbing"
          title={t('ui.maskToolbarMove')}
          aria-label={t('ui.maskToolbarMove')}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
          onDoubleClick={() => relocate(initial, true)}
          onKeyDown={(event) => {
            const delta: Record<string, [number, number]> = {
              ArrowLeft: [-0.05, 0],
              ArrowRight: [0.05, 0],
              ArrowUp: [0, -0.05],
              ArrowDown: [0, 0.05]
            }
            const offset = delta[event.key]
            if (offset) {
              event.preventDefault()
              event.stopPropagation()
              relocate({ x: latest.current.x + offset[0], y: latest.current.y + offset[1] }, true)
            }
          }}
        >
          <GripHorizontal size={16} />
        </button>
        {children}
      </div>
    </div>
  )
}
