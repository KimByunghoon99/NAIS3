import { sceneImageFilter } from './image-scope'
import type { SceneImageOwner } from '../../shared/types'
import { randomUUID } from 'crypto'
import { existsSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { BrowserWindow, dialog } from 'electron'
import { sceneAssetFileNames } from '../../shared/scene-assets'
import type { IpcInvokeMap } from '../../shared/types'
import { getDb } from '../db'
import { showOpenDialog } from '../dialogs'
import { t } from '../i18n'
import { getMemoryImage, isMemoryPath } from '../images/storage'
import { cleanWebp } from './production-export'

type ExportResult = IpcInvokeMap['scenes:exportAssets']['res']

export function writeSceneAsset(path: string, image: Buffer, replace: boolean): boolean {
  if (!replace) {
    try {
      writeFileSync(path, image, { flag: 'wx' })
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
      throw error
    }
  }
  // Replace only after the completed new file exists, preserving the old file on an encode/write error.
  const temporary = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temporary, image, { flag: 'wx' })
    renameSync(temporary, path)
    return true
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary)
  }
}

export async function exportSceneAssets(sceneId: number, owner?: SceneImageOwner): Promise<ExportResult> {
  const scope = sceneImageFilter(owner)
  const db = getDb()
  const scene = db.prepare('SELECT asset_code FROM gen_scenes WHERE id = ?').get(sceneId) as
    { asset_code: string | null } | undefined
  const picks = db
    .prepare(`SELECT file_path FROM images WHERE scene_id = ? AND favorite = 1${scope.clause} ORDER BY id ASC`)
    .all(sceneId, ...scope.args) as { file_path: string }[]
  const names = sceneAssetFileNames(scene?.asset_code, picks.length)
  if (!names) return { saved: 0, skipped: 0, missingCode: true }
  if (names.length === 0) return { saved: 0, skipped: 0 }

  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const choice = await showOpenDialog(win, {
    title: t('ui.sceneAssetExportFolder'),
    properties: ['openDirectory', 'createDirectory']
  })
  const directory = choice.filePaths[0]
  if (choice.canceled || !directory) return { saved: 0, skipped: 0, canceled: true }

  const targets = names.map((name) => join(directory, name))
  const knownOriginal = db.prepare(
    'SELECT 1 FROM images WHERE file_path = ? COLLATE NOCASE LIMIT 1'
  )
  const protectedFiles = new Set(
    targets.filter((target) => {
      if (!existsSync(target)) return false
      try {
        return Boolean(knownOriginal.get(target) || knownOriginal.get(realpathSync.native(target)))
      } catch {
        return true
      }
    })
  )
  const conflicts = new Set(
    targets.filter((target) => existsSync(target) && !protectedFiles.has(target))
  )
  let replace = false
  if (conflicts.size > 0) {
    const decision = await dialog.showMessageBox(win, {
      type: 'warning',
      message: t('ui.sceneAssetConflictsValue', conflicts.size),
      detail: names.filter((_, index) => conflicts.has(targets[index])).join(', '),
      buttons: [t('ui.cancel'), t('ui.sceneAssetSkipExisting'), t('ui.sceneAssetReplaceExisting')],
      defaultId: 1,
      cancelId: 0
    })
    if (decision.response === 0) return { saved: 0, skipped: 0, canceled: true }
    replace = decision.response === 2
  }

  let saved = 0
  let skipped = 0
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]
    const existed = conflicts.has(target)
    if (protectedFiles.has(target) || (existed && !replace)) {
      skipped++
      continue
    }
    try {
      const source = picks[i].file_path
      const buffer = isMemoryPath(source) ? getMemoryImage(source) : readFileSync(source)
      if (!buffer) {
        skipped++
        continue
      }
      const webp = await cleanWebp(buffer)
      if (writeSceneAsset(target, webp, existed && replace)) saved++
      else skipped++
    } catch {
      skipped++
    }
  }
  return { saved, skipped }
}
