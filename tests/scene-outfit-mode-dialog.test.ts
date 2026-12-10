// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { SceneOutfitModeDialog } from '../src/renderer/src/components/scene-outfit-mode-dialog'
import { automaticScene } from '../src/shared/character-outfits'
import type { NaisApi } from '../src/preload'

it('sets the shared rule for only the checked scenes while retaining their previous settings', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let value = JSON.stringify({
    version: 1,
    characters: {},
    scenes: {
      1: { ...automaticScene, situation: 'sports' },
      2: { ...automaticScene, outfitMode: 'nude' },
      3: { ...automaticScene, outfitMode: 'allNude' }
    }
  })
  const invoke = vi.fn(async (channel: string, request?: { value: string }) => {
    if (channel === 'settings:get') return { value }
    value = request!.value
  })
  window.nais = { invoke } as unknown as NaisApi
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const onClose = vi.fn()
  try {
    await act(async () =>
      root.render(createElement(SceneOutfitModeDialog, { sceneIds: [1, 2], onClose }))
    )
    const option = Array.from(document.querySelectorAll('label')).find((item) =>
      item.textContent?.startsWith('무릎 위')
    )!
    await act(async () => option.querySelector('input')!.click())
    const apply = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent === '적용'
    )!
    await act(async () => apply.click())
    expect(JSON.parse(value).scenes).toEqual({
      1: { ...automaticScene, situation: 'sports', outfitMode: 'aboveKnee' },
      2: { ...automaticScene, outfitMode: 'aboveKnee' },
      3: { ...automaticScene, outfitMode: 'allNude' }
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
