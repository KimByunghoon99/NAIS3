import { describe, expect, it } from 'vitest'
import {
  parseProjectBundle,
  mergeProjectBundles,
  removeProject,
  type ProjectBundle
} from '../src/shared/custom/project-bundle'

const sample = (): ProjectBundle => ({
  version: 1,
  projects: [
    {
      id: 'p1',
      name: '프로젝트',
      presets: [{ id: 'a', name: '풍경', prompt: '1.2::forest::', negativePrompt: '' }],
      imageIds: ['image-1']
    }
  ]
})

describe('custom project bundles', () => {
  it('preserves Unicode and prompt syntax on round trip', () => {
    expect(parseProjectBundle(JSON.parse(JSON.stringify(sample())))).toEqual(sample())
  })
  it('rejects invalid and duplicate image references', () => {
    const bundle = sample()
    bundle.projects[0].imageIds.push('image-1')
    expect(() => parseProjectBundle(bundle)).toThrow()
    expect(() => parseProjectBundle({ version: 2, projects: [] })).toThrow()
  })
  it('keeps existing projects on collision', () => {
    const existing = sample()
    const incoming = sample()
    incoming.projects[0].name = 'other'
    expect(mergeProjectBundles(existing, incoming)).toEqual({
      bundle: sample(),
      skippedIds: ['p1']
    })
  })
  it('removes only project metadata without mutating input', () => {
    const original = sample()
    expect(removeProject(original, 'p1').projects).toEqual([])
    expect(original).toEqual(sample())
  })
  it('rejects duplicate project and nested preset IDs', () => {
    const bundle = sample()
    bundle.projects.push(bundle.projects[0])
    expect(() => parseProjectBundle(bundle)).toThrow()
    const other = sample()
    other.projects[0].presets.push(other.projects[0].presets[0])
    expect(() => parseProjectBundle(other)).toThrow()
  })
})

it('round trips dashboard settings and prevents assigning the same preset to multiple outfits', () => {
  const bundle = sample()
  const outfit = {
    code: 'N1',
    name: '첫 의상',
    maskRequired: true,
    scenePresetIds: [1],
    maskOverrides: { '1:18': false },
    r2Folder: 'C01/N1'
  }
  bundle.projects[0].workspace = {
    scenePresetIds: [1],
    characterIds: [2],
    productionExportDir: 'C:/project/export',
    outfits: [outfit]
  }
  expect(parseProjectBundle(JSON.parse(JSON.stringify(bundle)))).toEqual(bundle)
  bundle.projects[0].workspace.outfits!.push({ ...outfit, code: 'N2' })
  expect(() => parseProjectBundle(bundle)).toThrow('Invalid outfit scene preset')
})
