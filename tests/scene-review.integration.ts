import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { closeDb, getDb, initDb } from '../src/main/db'
import { createPreset, createScene, sceneImages, setImageReview } from '../src/main/scenes/repo'

const env = vi.hoisted(() => ({ path: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => env.path, getLocale: () => 'en-US' },
  BrowserWindow: {},
  dialog: {},
  safeStorage: { isEncryptionAvailable: () => false }
}))

beforeEach(() => {
  env.path = mkdtempSync(join(tmpdir(), 'nais3-scene-review-'))
  initDb()
})

afterEach(() => {
  closeDb()
  rmSync(env.path, { recursive: true, force: true })
})

it('keeps files and history rows through rejection and re-selection', () => {
  const scene = createScene(createPreset('Review'), 'Test scene')
  const path = join(env.path, 'source.webp')
  writeFileSync(path, 'source')
  const id = Number(
    getDb()
      .prepare(
        "INSERT INTO images (file_path, kind, scene_id, payload_json) VALUES (?, 't2i', ?, '{}')"
      )
      .run(path, scene).lastInsertRowid
  )
  setImageReview(id, 'rejected')
  expect(sceneImages(scene, 10, 0).items[0]).toMatchObject({
    id,
    favorite: false,
    reviewStatus: 'rejected'
  })
  expect(readFileSync(path, 'utf8')).toBe('source')
  setImageReview(id, 'picked')
  const picked = sceneImages(scene, 10, 0, true).items[0]
  expect(picked).toMatchObject({ id, favorite: true })
  expect(picked).not.toHaveProperty('reviewStatus')
  setImageReview(id, 'candidate')
  expect(sceneImages(scene, 10, 0).items[0]).toMatchObject({
    id,
    favorite: false,
    reviewStatus: 'candidate'
  })
})
