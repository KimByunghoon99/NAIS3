import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs'
import { rm } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { expect, it, vi } from 'vitest'
import sharp from '../src/main/sharp'
import { cleanWebp, saveProductionFile } from '../src/main/scenes/production-export'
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
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
  }
})

it('removes embedded metadata and writes independent outfit numbers without overwriting', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'nais3-production-export-'))
  try {
    const pixels = Buffer.from(
      Array.from({ length: 4096 }, (_, i) => [20, 50, 100, i % 2 ? 255 : 254]).flat()
    )
    const input = await sharp(pixels, { raw: { width: 64, height: 64, channels: 4 } })
      .withExif({ IFD0: { ImageDescription: 'Original private generation metadata' } })
      .png()
      .toBuffer()
    expect((await sharp(input).metadata()).exif).toBeDefined()
    const output = await cleanWebp(input)
    const meta = await sharp(output).metadata()
    expect(meta.format).toBe('webp')
    expect(meta.exif).toBeUndefined()
    expect(meta.xmp).toBeUndefined()
    const rgba = await sharp(output).ensureAlpha().raw().toBuffer()
    expect(rgba.every((value, index) => index % 4 !== 3 || value === 255)).toBe(true)
    expect(await saveProductionFile(folder, 'N1', '1.webp', output)).toBe(true)
    expect(await saveProductionFile(folder, 'N1', '1.webp', output)).toBe(false)
    expect(await saveProductionFile(folder, 'N2', '1.webp', output)).toBe(true)
    expect(readFileSync(join(folder, 'N1', '1.webp'))).toEqual(output)
    expect(readdirSync(join(folder, 'N1'))).toEqual(['1.webp'])
    expect(await saveProductionFile(folder, null, '1.webp', output)).toBe(true)
    expect(await saveProductionFile(folder, null, '1.webp', output)).toBe(false)
    expect(readFileSync(join(folder, '1.webp'))).toEqual(output)
    await expect(saveProductionFile(folder, '../N3', '1.webp', output)).rejects.toThrow(
      'Invalid production export file'
    )
    await expect(saveProductionFile(folder, null, '../1.webp', output)).rejects.toThrow(
      'Invalid production export file'
    )
    expect(readdirSync(folder).sort()).toEqual(['1.webp', 'N1', 'N2'])
  } finally {
    // Windows may briefly lock a freshly written image while its contents are scanned.
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(
      () => {}
    )
  }
})
