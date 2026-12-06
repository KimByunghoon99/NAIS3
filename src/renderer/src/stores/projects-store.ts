import { create } from 'zustand'
import {
  PROJECTS_SETTING,
  readProjectState,
  removeProject,
  type CustomProject,
  type ProjectState,
  type ProjectWorkspace
} from '@shared/custom/project-bundle'
import { modelCapabilities } from '@shared/nai-models'
import { enabledCharacters, useCharactersStore } from './characters-store'
import { useGenerationStore } from './generation-store'
import { applyPromptPreset, usePromptPresetsStore } from './prompt-presets-store'
import { useScenesStore } from './scenes-store'

interface ProjectsStore extends ProjectState {
  loaded: boolean
  busy: boolean
  load: () => Promise<void>
  saveCurrent: (name: string, captureDirectory: boolean, replaceId?: string) => Promise<void>
  activate: (id: string | null) => Promise<void>
  configure: (name: string, workspace: ProjectWorkspace, id?: string) => Promise<string>
  forget: (id: string) => Promise<void>
}

async function persist(state: ProjectState): Promise<ProjectState> {
  const raw = JSON.stringify({ version: 1, projects: state.projects, activeId: state.activeId })
  const parsed = readProjectState(raw)
  await window.nais.invoke('settings:set', { key: PROJECTS_SETTING, value: raw })
  return parsed
}

async function captureWorkspace(
  previous?: ProjectWorkspace,
  captureDirectory = false
): Promise<ProjectWorkspace> {
  const scene = useScenesStore.getState()
  const current = scene.presets.find((preset) => preset.id === scene.activePresetId)
  const artists = usePromptPresetsStore.getState()
  const artist = artists.presets.find(
    (preset) => preset.id === artists.activeId && preset.params?.artistProfile
  )
  const workspace: ProjectWorkspace = {
    ...previous,
    scenePresetIds: [
      ...new Set([...(previous?.scenePresetIds ?? []), ...(current ? [current.id] : [])])
    ],
    ...(current ? { defaultScenePresetId: current.id } : {}),
    ...(artist ? { artistPresetId: artist.id } : {}),
    characterIds: enabledCharacters().map((character) => character.id)
  }
  if (captureDirectory && window.nais.runtime !== 'browser') {
    const result = await window.nais.invoke('settings:getSaveDir', { target: 'scene' })
    workspace.sceneSaveDir = result.isDefault ? '' : result.dir
  } else if (previous?.sceneSaveDir !== undefined) {
    workspace.sceneSaveDir = previous.sceneSaveDir
  }
  return workspace
}

export function isGenerationActive(): boolean {
  return !!useGenerationStore
    .getState()
    .queue?.items.some((item) => item.state === 'generating' || item.state === 'pending')
}

export const useProjectsStore = create<ProjectsStore>((set, get) => ({
  version: 1,
  projects: [],
  activeId: null,
  loaded: false,
  busy: false,
  load: async () => {
    const { value } = await window.nais.invoke('settings:get', { key: PROJECTS_SETTING })
    set({ ...readProjectState(value), loaded: true })
  },
  saveCurrent: async (name, captureDirectory, replaceId) => {
    if (get().busy || !get().loaded || !name.trim()) return
    set({ busy: true })
    try {
      const existing = get().projects.find((project) => project.id === replaceId)
      const workspace = await captureWorkspace(existing?.workspace, captureDirectory)
      const project: CustomProject = {
        id: existing?.id ?? crypto.randomUUID(),
        name: name.trim(),
        presets: existing?.presets ?? [],
        imageIds: existing?.imageIds ?? [],
        workspace
      }
      const projects = existing
        ? get().projects.map((item) => (item.id === existing.id ? project : item))
        : [...get().projects, project]
      set(await persist({ version: 1, projects, activeId: project.id }))
    } finally {
      set({ busy: false })
    }
  },
  configure: async (name, workspace, id) => {
    if (get().busy || !get().loaded || !name.trim()) throw new Error('Invalid project change')
    set({ busy: true })
    try {
      const existing = id ? get().projects.find((project) => project.id === id) : undefined
      if (id && !existing) throw new Error('Project no longer exists')
      const resolvedId = existing?.id ?? crypto.randomUUID()
      const project: CustomProject = {
        id: resolvedId,
        name: name.trim(),
        workspace,
        imageIds: existing?.imageIds ?? [],
        presets: existing?.presets ?? []
      }
      const projects = existing
        ? get().projects.map((item) => (item.id === resolvedId ? project : item))
        : [...get().projects, project]
      set(await persist({ version: 1, projects, activeId: get().activeId }))
      return resolvedId
    } finally {
      set({ busy: false })
    }
  },
  activate: async (id) => {
    if (get().busy || !get().loaded || isGenerationActive()) return
    const project = get().projects.find((item) => item.id === id)
    if (id !== null && !project) return
    set({ busy: true })
    try {
      const workspace = project?.workspace
      if (workspace) {
        const artists = usePromptPresetsStore.getState()
        if (!artists.loaded) await artists.load()
        if (workspace.artistPresetId !== undefined) applyPromptPreset(workspace.artistPresetId)
        const scenes = useScenesStore.getState()
        await scenes.loadPresets()
        if (
          workspace.defaultScenePresetId &&
          useScenesStore
            .getState()
            .presets.some((preset) => preset.id === workspace.defaultScenePresetId)
        )
          await scenes.setActivePreset(workspace.defaultScenePresetId)
        const chars = useCharactersStore.getState()
        if (!chars.loaded) await chars.load()
        const model = useGenerationStore.getState().request.model
        await chars.applyProjectCharacters(
          workspace.characterIds,
          modelCapabilities(model).maxCharacters
        )
        if (workspace.sceneSaveDir !== undefined && window.nais.runtime !== 'browser') {
          if (isGenerationActive())
            throw new Error('Cannot change the save directory during generation')
          await window.nais.invoke('settings:set', {
            key: 'scene_save_dir',
            value: workspace.sceneSaveDir
          })
        }
        if (workspace.productionExportDir !== undefined && window.nais.runtime !== 'browser') {
          await window.nais.invoke('settings:set', {
            key: 'production_export_folder',
            value: workspace.productionExportDir
          })
        }
      }
      set(await persist({ ...get(), activeId: id }))
    } finally {
      set({ busy: false })
    }
  },
  forget: async (id) => {
    if (get().busy || !get().loaded) return
    set({ busy: true })
    try {
      const bundle = removeProject(get(), id)
      set(await persist({ ...bundle, activeId: get().activeId }))
    } finally {
      set({ busy: false })
    }
  }
}))
