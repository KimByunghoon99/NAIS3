import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { closeDb, getDb, initDb } from '../src/main/db'
import { createCharacter } from '../src/main/characters/repo'
import {
  assignSceneImageOwner,
  bulkClearFavorites,
  createPreset,
  createScene,
  listScenes,
  sceneImages
} from '../src/main/scenes/repo'

const testProfile = vi.hoisted(() => ({ directory: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => testProfile.directory, getLocale: () => 'ko' },
  BrowserWindow: {},
  dialog: {}
}))

it('scopes covers, favorite counts, lists and bulk clearing to the primary character', () => {
  testProfile.directory = mkdtempSync(join(tmpdir(), 'nais3-scene-owner-'))
  try {
    initDb()
    const presetId = createPreset('Shared')
    const sceneId = createScene(presetId, '048')
    const db = getDb()
    const add = db.prepare(
      "INSERT INTO images (file_path, thumbnail, kind, payload_json, scene_id, favorite) VALUES (?, ?, 'scene', ?, ?, ?)"
    )
    const image = (file: string, payload: unknown, favorite: number) =>
      Number(
        add.run(file, Buffer.from('thumb'), JSON.stringify(payload), sceneId, favorite)
          .lastInsertRowid
      )
    const a1 = image('a.webp', { nais3: { sceneOwnerId: 11 } }, 1)
    const b1 = image('b.webp', { nais3: { sceneOwnerId: 22, characterNames: ['A'] } }, 1)
    const a2 = image('a-old.webp', { nais3: { characterNames: ['A', 'other'] } }, 1)
    const b2 = image(
      'b-old.webp',
      {
        parameters: { v4_prompt: { caption: { char_captions: [{ char_caption: 'blue hair' }] } } }
      },
      0
    )
    const unknown = image(
      'unknown.webp',
      { nais3: { original: 'kept' }, parameters: { seed: 42 } },
      1
    )
    const a = { id: 11, legacyName: 'A', legacyPrompt: 'green hair' }
    const b = { id: 22, legacyName: 'B', legacyPrompt: 'blue hair' }
    expect(listScenes(presetId, a)[0]).toMatchObject({
      favoriteCount: 2,
      imageCount: 2,
      thumbnailPath: 'a-old.webp'
    })
    expect(listScenes(presetId, b)[0]).toMatchObject({
      favoriteCount: 1,
      imageCount: 2,
      thumbnailPath: 'b.webp'
    })
    expect(sceneImages(sceneId, 10, 0, true, a).items.map(({ id }) => id)).toEqual([a2, a1])
    expect(sceneImages(sceneId, 10, 0, false, b).items.map(({ id }) => id)).toEqual([b2, b1])
    expect(sceneImages(sceneId, 10, 0).total).toBe(5)
    bulkClearFavorites([sceneId], a)
    expect(sceneImages(sceneId, 10, 0, true, a).total).toBe(0)
    expect(sceneImages(sceneId, 10, 0, true, b).items.map(({ id }) => id)).toEqual([b1])
    expect(sceneImages(sceneId, 10, 0, true).total).toBe(2)
    const c = createCharacter('C', null)
    expect(
      assignSceneImageOwner({ characterId: c, targets: { imageIds: [unknown, unknown] } })
    ).toBe(1)
    expect(sceneImages(sceneId, 10, 0, true, { id: c }).items[0]).toMatchObject({
      id: unknown,
      favorite: true
    })
    const payload = db
      .prepare('SELECT payload_json FROM images WHERE id = ?')
      .pluck()
      .get(unknown) as string
    expect(JSON.parse(payload)).toEqual({
      nais3: { original: 'kept', sceneOwnerId: c },
      parameters: { seed: 42 }
    })
    expect(
      assignSceneImageOwner({
        characterId: c,
        targets: { covers: [{ sceneId, filePath: 'b.webp' }] }
      })
    ).toBe(1)
    expect(sceneImages(sceneId, 10, 0, true, { id: c }).items.map(({ id }) => id)).toEqual([
      unknown,
      b1
    ])
  } finally {
    closeDb()
    rmSync(testProfile.directory, { recursive: true, force: true })
  }
})
