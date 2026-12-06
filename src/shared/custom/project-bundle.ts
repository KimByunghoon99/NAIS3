import { parsePresetBundle, type CustomPromptPreset } from './preset-bundle'

export interface CustomProject {
  id: string
  name: string
  presets: CustomPromptPreset[]
  imageIds: string[]
}

export interface ProjectBundle {
  version: 1
  projects: CustomProject[]
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseProjectBundle(value: unknown): ProjectBundle {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.projects)) {
    throw new Error('Unsupported project bundle')
  }
  const ids = new Set<string>()
  const projects = value.projects.map((item: unknown): CustomProject => {
    if (!record(item)) throw new Error('Invalid project')
    const { id, name, presets, imageIds } = item
    if (typeof id !== 'string' || !id.trim() || typeof name !== 'string' || !name.trim() ||
        !Array.isArray(imageIds)) throw new Error('Invalid project fields')
    if (ids.has(id)) throw new Error('Duplicate project ID')
    ids.add(id)
    const images = imageIds.map((imageId: unknown): string => {
      if (typeof imageId !== 'string' || !imageId.trim()) throw new Error('Invalid image ID')
      return imageId
    })
    if (new Set(images).size !== images.length) throw new Error('Duplicate image ID')
    return { id, name, presets: parsePresetBundle({ version: 1, presets }).presets, imageIds: images }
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
