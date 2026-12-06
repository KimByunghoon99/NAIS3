import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { closeDb, getDb, initDb } from '../src/main/db'
import {
  createCharacter,
  duplicateCharacter,
  listCharacters,
  updateCharacter
} from '../src/main/characters/repo'

const config = vi.hoisted(() => ({ path: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => config.path, getLocale: () => 'en-US' },
  BrowserWindow: {},
  dialog: {},
  safeStorage: { isEncryptionAvailable: () => false }
}))

beforeEach(() => {
  config.path = mkdtempSync(join(tmpdir(), 'nais3-character-slots-'))
  initDb()
})

afterEach(() => {
  closeDb()
  rmSync(config.path, { recursive: true, force: true })
})

it('persists slots alongside the flattened prompt, including when duplicating a card', () => {
  const id = createCharacter('Portrait', null)
  const slots = {
    appearance: '1.2::portrait::',
    hair: 'blue hair',
    outfit: 'coat',
    expression: '',
    pose: ''
  }
  updateCharacter(id, { promptSlots: slots })
  const copy = duplicateCharacter(id)
  const rows = listCharacters().items
  expect(rows.find((card) => card.id === id)).toMatchObject({
    prompt: '1.2::portrait::, blue hair, coat',
    promptSlots: slots
  })
  expect(rows.find((card) => card.id === copy)).toMatchObject({
    promptSlots: slots,
    enabled: false
  })

  updateCharacter(id, { promptSlots: null })
  expect(listCharacters().items.find((card) => card.id === id)).toMatchObject({
    prompt: '1.2::portrait::, blue hair, coat'
  })
  expect(listCharacters().items.find((card) => card.id === id)).not.toHaveProperty('promptSlots')
})

it('keeps the flattened text readable if restored slot metadata is invalid', () => {
  const id = createCharacter('Legacy', null)
  updateCharacter(id, { prompt: 'portrait, coat' })
  getDb().prepare('UPDATE character_prompts SET prompt_slots_json = ? WHERE id = ?').run('{', id)
  expect(listCharacters().items.find((card) => card.id === id)).toMatchObject({
    prompt: 'portrait, coat'
  })
  expect(listCharacters().items.find((card) => card.id === id)).not.toHaveProperty('promptSlots')
})
