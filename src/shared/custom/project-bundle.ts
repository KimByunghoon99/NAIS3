import { parsePresetBundle, type CustomPromptPreset } from './preset-bundle'

export interface CustomProject {
  id: string
  name: string
  presets: CustomPromptPreset[]
  imageIds: string[]
  workspace?: ProjectWorkspace
}

export const PROJECTS_SETTING = 'studio_projects_v1'

export interface ProjectWorkspace {
  scenePresetIds: number[]
  defaultScenePresetId?: number
  artistPresetId?: number
  characterIds: number[]
  /** Empty string restores the application's default directory. */
  sceneSaveDir?: string
}

export interface ProjectState extends ProjectBundle {
  activeId: string | null
}

export interface ProjectBundle {
  version: 1
  projects: CustomProject[]
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function positiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function readIds(value: unknown): number[] {
  if (!Array.isArray(value) || !value.every(positiveId))
    throw new Error('Invalid project references')
  return [...new Set(value)]
}

function parseProjectWorkspace(value: unknown): ProjectWorkspace {
  if (!record(value)) throw new Error('Invalid project workspace')
  const scenePresetIds = readIds(value.scenePresetIds)
  const characterIds = readIds(value.characterIds)
  const { defaultScenePresetId, artistPresetId, sceneSaveDir } = value
  if (
    defaultScenePresetId !== undefined &&
    (!positiveId(defaultScenePresetId) || !scenePresetIds.includes(defaultScenePresetId))
  )
    throw new Error('Invalid default scene preset')
  if (artistPresetId !== undefined && !positiveId(artistPresetId))
    throw new Error('Invalid artist preset')
  if (sceneSaveDir !== undefined && typeof sceneSaveDir !== 'string')
    throw new Error('Invalid scene save directory')
  return {
    scenePresetIds,
    characterIds,
    ...(defaultScenePresetId === undefined ? {} : { defaultScenePresetId }),
    ...(artistPresetId === undefined ? {} : { artistPresetId }),
    ...(sceneSaveDir === undefined ? {} : { sceneSaveDir })
  }
}

export function readProjectState(raw: string | null): ProjectState {
  if (raw === null) return { version: 1, projects: [], activeId: null }
  const value = JSON.parse(raw)
  const bundle = parseProjectBundle(value)
  return {
    ...bundle,
    activeId: bundle.projects.some((project) => project.id === value.activeId)
      ? value.activeId
      : null
  }
}

export function parseProjectBundle(value: unknown): ProjectBundle {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.projects)) {
    throw new Error('Unsupported project bundle')
  }
  const ids = new Set<string>()
  const projects = value.projects.map((item: unknown): CustomProject => {
    if (!record(item)) throw new Error('Invalid project')
    const { id, name, presets, imageIds } = item
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof name !== 'string' ||
      !name.trim() ||
      !Array.isArray(imageIds)
    )
      throw new Error('Invalid project fields')
    if (ids.has(id)) throw new Error('Duplicate project ID')
    ids.add(id)
    const images = imageIds.map((imageId: unknown): string => {
      if (typeof imageId !== 'string' || !imageId.trim()) throw new Error('Invalid image ID')
      return imageId
    })
    if (new Set(images).size !== images.length) throw new Error('Duplicate image ID')
    return {
      id,
      name,
      presets: parsePresetBundle({ version: 1, presets }).presets,
      imageIds: images,
      ...(item.workspace === undefined ? {} : { workspace: parseProjectWorkspace(item.workspace) })
    }
  })
  return { version: 1, projects }
}

/** Project membership is metadata only; removing a project never deletes image files. */
export function removeProject(bundle: ProjectBundle, id: string): ProjectBundle {
  const validated = parseProjectBundle(bundle)
  return { version: 1, projects: validated.projects.filter((project) => project.id !== id) }
}

export function mergeProjectBundles(existing: ProjectBundle, incoming: ProjectBundle) {
  const bundle = parseProjectBundle(existing)
  const next = parseProjectBundle(incoming)
  const ids = new Set(bundle.projects.map((project) => project.id))
  const skippedIds: string[] = []
  for (const project of next.projects) {
    if (ids.has(project.id)) skippedIds.push(project.id)
    else {
      bundle.projects.push(project)
      ids.add(project.id)
    }
  }
  return { bundle, skippedIds }
}
