// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { NaisApi } from '../src/preload'
import type { CharacterCard, Scene, ScenePreset } from '../src/shared/types'
import { CharacterOutfitsDialog } from '../src/renderer/src/components/character-outfits-dialog'
import { useCharactersStore } from '../src/renderer/src/stores/characters-store'
import { useScenesStore } from '../src/renderer/src/stores/scenes-store'
import { OUTFITS_SETTING } from '../src/shared/character-outfits'

it('converts a card in the dialog, previews inferred exclusion and queues the saved outfit', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const card = {
    id: 1,
    name: 'Fixture',
    enabled: true,
    prompt: 'red hair, 1.25::green shirt::, boots',
    negativePrompt: '[sandals]',
    center: { x: 0.5, y: 0.5 }
  } as CharacterCard
  const upper = {
    id: 9,
    name: '001',
    prompt: 'upper body',
    negativePrompt: '',
    width: 800,
    height: 1200
  } as Scene
  const full = { ...upper, id: 10, name: '002', prompt: 'full body' }
  const settings = new Map<string, string>()
  const invoke = vi.fn(async (channel: string, req?: { key?: string; value?: string }) => {
    if (channel === 'scenes:list') return { items: [upper, full] }
    if (channel === 'settings:get') return { value: settings.get(req?.key ?? '') ?? null }
    if (channel === 'settings:set') settings.set(req!.key!, req!.value!)
    return {}
  })
  window.nais = { invoke, on: () => () => {} } as NaisApi
  useCharactersStore.setState({ items: [card] })
  useScenesStore.setState({
    scenes: [upper, full],
    presets: [{ id: 1, name: 'Common' } as ScenePreset],
    activePresetId: 1,
    activeCastId: '',
    selectedId: null
  })
  const button = (text: string): HTMLButtonElement =>
    Array.from(document.querySelectorAll('button')).find((item) => item.textContent === text)!
  const preview = (): string[] =>
    Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea[readonly]'))
      .slice(-2)
      .map((item) => item.value)
  try {
    await act(async () => root.render(createElement(CharacterOutfitsDialog, { onClose: () => {} })))
    await act(async () => button('기존 캐릭터 변환').click())
    expect(preview()).toEqual(['red hair, 1.25::green shirt::', ''])
    expect(document.body.textContent).toContain('현재 구도에서 슬롯이 화면 밖에 있음')
    const sceneSelect = Array.from(document.querySelectorAll('select')).find((select) =>
      Array.from(select.options).some((option) => option.textContent === '002')
    )!
    await act(async () => {
      sceneSelect.value = '10'
      sceneSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(preview()).toEqual(['red hair, 1.25::green shirt::, boots', '[sandals]'])
    await act(async () => button('변경 저장').click())
    expect(settings.has(OUTFITS_SETTING)).toBe(true)
    await useScenesStore.getState().generateOne(upper.id)
    expect(invoke).toHaveBeenCalledWith(
      'queue:enqueue',
      expect.objectContaining({
        request: expect.objectContaining({
          sceneId: 9,
        sceneOwnerId: card.id,
          characterPrompts: [
            expect.objectContaining({
              prompt: 'red hair, 1.25::green shirt::',
              negativePrompt: ''
            })
          ]
        })
      })
    )
    expect(useCharactersStore.getState().items[0].prompt).toBe(card.prompt)
    const guest = { ...card, id: 2, enabled: false, prompt: 'guest', negativePrompt: '' }
    await act(async () => useCharactersStore.setState({ items: [card, guest] }))
    const bundle = JSON.parse(settings.get(OUTFITS_SETTING)!)
    bundle.scenes[upper.id] = { framing: 'auto', situation: 'default', extraCharacterId: guest.id }
    settings.set(OUTFITS_SETTING, JSON.stringify(bundle))
    await useScenesStore.getState().generateOne(upper.id)
    expect(invoke.mock.calls.at(-1)?.[1]).toMatchObject({
      request: {
        characterPrompts: [
          expect.objectContaining({ prompt: 'red hair, 1.25::green shirt::' }),
          expect.objectContaining({ prompt: 'guest', enabled: true })
        ]
      }
    })
    await act(async () =>
      useCharactersStore.setState({ items: [card, { ...guest, enabled: true }] })
    )
    await useScenesStore.getState().generateOne(upper.id)
    expect(invoke.mock.calls.at(-1)?.[1]).toMatchObject({
      request: {
        characterPrompts: [
          expect.objectContaining({ prompt: 'red hair, 1.25::green shirt::' }),
          expect.objectContaining({ prompt: 'guest', enabled: true })
        ]
      }
    })
  } finally {
    await act(async () => root.unmount())
    node.remove()
    vi.unstubAllGlobals()
  }
})
