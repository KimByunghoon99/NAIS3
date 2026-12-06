import { createHash } from 'crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { expect, it, vi } from 'vitest'
import { closeDb, getDb, initDb } from '../src/main/db'
import { setSetting } from '../src/main/db/settings'
import { projectAudit } from '../src/main/scenes/project-audit'
import { createPreset, createScene } from '../src/main/scenes/repo'
import { PROJECTS_SETTING } from '../src/shared/custom/project-bundle'
import sharp from '../src/main/sharp'

const env = vi.hoisted(() => ({ path: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => env.path, getLocale: () => 'en-US' },
  BrowserWindow: {},
  dialog: {},
  safeStorage: { isEncryptionAvailable: () => false }
}))

it('audits the selected asset source, its saved mask and the expected output path separately', async () => {
  env.path = await mkdtemp(join(tmpdir(), 'nais3-project-audit-'))
  try {
    initDb()
    const preset = createPreset('Outfit')
    const scene = createScene(preset, '10_sample')
    getDb().prepare('UPDATE gen_scenes SET asset_target = 2 WHERE id = ?').run(scene)
    const source = join(env.path, 'source.png')
    const bytes = await sharp({
      create: { width: 64, height: 64, channels: 4, background: '#d08050' }
    })
      .png()
      .toBuffer()
    await writeFile(source, bytes)
    getDb()
      .prepare(
        "INSERT INTO images (file_path, kind, scene_id, payload_json, favorite) VALUES (?, 't2i', ?, '{}', 1)"
      )
      .run(source, scene)
    const mask = await sharp({
      create: { width: 64, height: 64, channels: 4, background: '#ffffff' }
    })
      .png()
      .toBuffer()
    setSetting(
      'studio_mask:' + createHash('sha256').update(bytes).digest('hex'),
      JSON.stringify({ maskBase64: mask.toString('base64'), fill: 'black' })
    )
    const output = join(env.path, 'publication')
    await mkdir(join(output, 'N1'), { recursive: true })
    await writeFile(join(output, 'N1', '10.webp'), await sharp(bytes).webp().toBuffer())
    setSetting(
      PROJECTS_SETTING,
      JSON.stringify({
        version: 1,
        activeId: 'inspection',
        projects: [
          {
            id: 'inspection',
            name: 'Publication',
            presets: [],
            imageIds: [],
            workspace: {
              characterIds: [],
              scenePresetIds: [preset],
              productionExportDir: output,
              outfits: [
                { code: 'N1', name: 'Default', scenePresetIds: [preset], maskRequired: true }
              ]
            }
          }
        ]
      })
    )
    const [outfit] = await projectAudit('inspection')
    expect(outfit.scenes[0].files).toEqual([
      { name: '10.webp', r2Path: 'N1/10.webp', sourcePath: source, local: 'ready', mask: 'ready' },
      {
        name: '10_2.webp',
        r2Path: 'N1/10_2.webp',
        sourcePath: undefined,
        local: 'missing',
        mask: 'missing'
      }
    ])
  } finally {
    closeDb()
    await rm(env.path, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(
      () => {}
    )
  }
})
