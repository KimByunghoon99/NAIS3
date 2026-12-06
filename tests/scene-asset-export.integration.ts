import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { expect, it, vi } from 'vitest'
import { writeSceneAsset } from '../src/main/scenes/asset-export'

vi.mock('electron', () => ({ app: {}, BrowserWindow: {}, dialog: {}, safeStorage: {} }))

it('skips collisions by default and atomically replaces an explicitly approved output', () => {
  const folder = mkdtempSync(join(tmpdir(), 'nais3-asset-export-'))
  const output = join(folder, '01A.webp')
  try {
    expect(writeSceneAsset(output, Buffer.from('first'), false)).toBe(true)
    expect(writeSceneAsset(output, Buffer.from('second'), false)).toBe(false)
    expect(readFileSync(output, 'utf8')).toBe('first')
    expect(writeSceneAsset(output, Buffer.from('second'), true)).toBe(true)
    expect(readFileSync(output, 'utf8')).toBe('second')
    expect(readdirSync(folder)).toEqual(['01A.webp'])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
