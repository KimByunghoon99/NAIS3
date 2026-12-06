// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { MaskToolbar } from '../src/renderer/src/components/mask-toolbar'

afterEach(() => {
  localStorage.removeItem('mask_toolbar_position')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('moves by the grip, clamps to the editor, remembers its position and resets on double click', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(h(MaskToolbar, { key: 'first', children: 'tools' })))
    const bounds = container.firstElementChild as HTMLElement
    const toolbar = container.querySelector('[role=toolbar]') as HTMLElement
    const grip = toolbar.querySelector('button')!
    vi.spyOn(grip, 'setPointerCapture').mockImplementation(() => {})
    vi.spyOn(bounds, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 500))
    vi.spyOn(toolbar, 'getBoundingClientRect').mockReturnValue(new DOMRect(250, 460, 300, 40))
    await act(async () => {
      for (const [type, x, y] of [
        ['pointerdown', 260, 470],
        ['pointermove', 110, -10],
        ['pointerup', 110, -10]
      ] as const) {
        grip.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerId: 2,
            clientX: x,
            clientY: y
          })
        )
      }
    })
    expect(toolbar.style.left).toBe('20%')
    expect(toolbar.style.top).toBe('0%')
    await act(async () => root.render(h(MaskToolbar, { key: 'second', children: 'tools' })))
    const reopened = container.querySelector('[role=toolbar]') as HTMLElement
    expect(reopened.style.left).toBe('20%')
    await act(async () =>
      reopened.querySelector('button')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    )
    expect(reopened.style.left).toBe('50%')
    expect(reopened.style.top).toBe('100%')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
