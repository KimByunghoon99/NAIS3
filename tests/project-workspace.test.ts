// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import type { NaisApi } from '../src/preload/index'
import type { CharacterCard } from '../src/shared/types'
import { PROJECTS_SETTING, readProjectState } from '../src/shared/custom/project-bundle'
import { useProjectsStore } from '../src/renderer/src/stores/projects-store'
import { DEFAULT_REQUEST, useGenerationStore } from '../src/renderer/src/stores/generation-store'
import { useCharactersStore } from '../src/renderer/src/stores/characters-store'
import { usePromptPresetsStore } from '../src/renderer/src/stores/prompt-presets-store'
import { useScenesStore } from '../src/renderer/src/stores/scenes-store'

it('restores linked scenes and cards from a saved project, and leaves the cards after removing links', async () => {
  const persisted = new Map<string, string>()
  const presets = [
    { id: 3, name: 'Day', defaultWidth: null, defaultHeight: null, characterIds: null },
    { id: 4, name: 'Night', defaultWidth: null, defaultHeight: null, characterIds: null }
  ]
  const invoke = vi.fn(async (channel: string, request: Record<string, unknown>) => {
    if (channel === 'settings:get') return { value: persisted.get(String(request.key)) ?? null }
    if (channel === 'settings:set') persisted.set(String(request.key), String(request.value))
    if (channel === 'scenePresets:list') return { items: presets }
    if (channel === 'scenes:list') return { items: [] }
    if (channel === 'scenes:reservedTotal') return { total: 0 }
    return undefined
  })
  window.nais = { invoke, runtime: 'browser' } as unknown as NaisApi
  const card: CharacterCard = {
    id: 7,
    name: 'Ada',
    prompt: 'portrait',
    negativePrompt: '',
    thumbnail: '',
    enabled: true,
    center: { x: 0.5, y: 0.5 },
    folderId: null
  }
  useGenerationStore.setState({ queue: null, request: { ...DEFAULT_REQUEST } })
  useScenesStore.setState({ presets, activePresetId: 3 })
  useCharactersStore.setState({ items: [card], loaded: true })
  usePromptPresetsStore.setState({ presets: [], activeId: null, loaded: true })
  useProjectsStore.setState({ projects: [], activeId: null, loaded: false })
  await useProjectsStore.getState().load()
  await useProjectsStore.getState().saveCurrent('Studio', false)
  const id = useProjectsStore.getState().activeId!
  expect(readProjectState(persisted.get(PROJECTS_SETTING)!).projects[0].workspace).toEqual({
    scenePresetIds: [3],
    defaultScenePresetId: 3,
    characterIds: [7]
  })
  useScenesStore.setState({ activePresetId: 4 })
  useCharactersStore.setState({ items: [{ ...card, enabled: false }] })
  await useProjectsStore.getState().activate(id)
  expect(useScenesStore.getState().activePresetId).toBe(3)
  expect(useCharactersStore.getState().items[0].enabled).toBe(true)
  expect(invoke).toHaveBeenCalledWith('chars:update', { id: 7, patch: { enabled: true } })

  await useProjectsStore.getState().forget(id)
  expect(useProjectsStore.getState().activeId).toBeNull()
  expect(useCharactersStore.getState().items).toHaveLength(1)
  expect(useScenesStore.getState().presets).toHaveLength(2)
})
