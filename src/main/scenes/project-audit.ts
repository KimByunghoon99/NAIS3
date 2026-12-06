import { createHash } from 'crypto'
import { readFile, stat } from 'fs/promises'
import { join } from 'path'
import { readProjectState, PROJECTS_SETTING } from '../../shared/custom/project-bundle'
import { readMaskDraft } from '../../shared/mask-copy'
import {
  markProjectR2Conflicts,
  planProjectOutfit,
  type MaskState,
  type ProjectAuditOutfit
} from '../../shared/project-assets'
import { getDb } from '../db'
import { getSetting } from '../db/settings'
import { getMemoryImage, isMemoryPath } from '../images/storage'
import sharp from '../sharp'
import { listScenes } from './repo'

export async function maskState(filePath: string): Promise<MaskState> {
  try {
    const bytes = isMemoryPath(filePath) ? getMemoryImage(filePath) : await readFile(filePath)
    if (!bytes) return 'unknown'
    const key = 'studio_mask:' + createHash('sha256').update(bytes).digest('hex')
    const draft = readMaskDraft(getSetting(key))
    if (!draft) return 'missing'
    const mask = await sharp(Buffer.from(draft.maskBase64, 'base64'), {
      limitInputPixels: 4096 * 4096
    })
      .ensureAlpha()
      .toColourspace('srgb')
      .raw()
      .toBuffer()
    for (let index = 0; index < mask.length; index += 4)
      if (mask[index] >= 128 && mask[index + 3] >= 128) return 'ready'
    return 'missing'
  } catch {
    return 'unknown'
  }
}

export async function projectAudit(projectId: string): Promise<ProjectAuditOutfit[]> {
  const project = readProjectState(getSetting(PROJECTS_SETTING)).projects.find(
    (row) => row.id === projectId
  )
  const workspace = project?.workspace
  if (!workspace?.outfits?.length) return []
  const presets = new Map(workspace.scenePresetIds.map((id) => [id, listScenes(id)]))
  const outfits = workspace.outfits.map((outfit) => planProjectOutfit(outfit, presets))
  markProjectR2Conflicts(outfits)
  const getPicks = getDb().prepare(
    'SELECT file_path FROM images WHERE scene_id = ? AND favorite = 1 ORDER BY id ASC LIMIT ?'
  )
  const tasks = outfits.flatMap(({ outfit, scenes }) =>
    scenes.flatMap((scene) => {
      const picks = getPicks.all(scene.id, scene.files.length) as { file_path: string }[]
      return scene.files.map((file, index) => ({
        file,
        sourcePath: picks[index]?.file_path,
        outfit,
        maskRequired: scene.maskRequired
      }))
    })
  )
  let cursor = 0
  const visit = async (): Promise<void> => {
    for (let entry = tasks[cursor++]; entry; entry = tasks[cursor++]) {
      const { file, sourcePath, outfit, maskRequired } = entry
      file.sourcePath = sourcePath
      if (sourcePath && maskRequired) file.mask = await maskState(sourcePath)
      if (workspace.productionExportDir) {
        try {
          const output = await stat(join(workspace.productionExportDir, outfit.code, file.name))
          file.local = output.isFile() && output.size > 0 ? 'ready' : 'missing'
        } catch (error) {
          if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? ''))
            file.local = 'missing'
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(tasks.length, 4) }, visit))
  return outfits
}
