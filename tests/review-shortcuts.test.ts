// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { bindShortcuts, reviewShortcutFromEvent } from '../src/renderer/src/stores/shortcuts-store'

it('recognizes review keys, and does not capture text editing commands', () => {
  expect(reviewShortcutFromEvent(new KeyboardEvent('keydown', { key: 'a' }))).toBe('reviewPick')
  expect(reviewShortcutFromEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))).toBe(
    'reviewUndo'
  )
  expect(
    reviewShortcutFromEvent(new KeyboardEvent('keydown', { key: 'd', repeat: true }))
  ).toBeUndefined()

  const input = document.createElement('input')
  const edit = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true })
  input.addEventListener('keydown', (event) =>
    expect(reviewShortcutFromEvent(event)).toBeUndefined()
  )
  input.dispatchEvent(edit)
  expect(edit.defaultPrevented).toBe(false)
})

it('does not consume review keys in the application outside the image reviewer', () => {
  const unbind = bindShortcuts()
  try {
    const reject = new KeyboardEvent('keydown', { key: 'd', cancelable: true })
    window.dispatchEvent(reject)
    expect(reject.defaultPrevented).toBe(false)
  } finally {
    unbind()
  }
})
