import { randomUUID } from 'crypto'
import { constants } from 'fs'
import { copyFile, link, mkdir, realpath, unlink, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { clearAlphaMetadata, normalizeOutfitCode } from '../../shared/production-export'
import sharp from '../sharp'

export const PRODUCTION_EXPORT_FOLDER = 'production_export_folder'

export async function cleanWebp(source: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(source)
    .rotate()
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  clearAlphaMetadata(data)
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .webp({ quality: 90 })
    .toBuffer()
}

export async function saveProductionFile(
  root: string,
  outfitCode: string | null,
  name: string,
  data: Uint8Array
): Promise<boolean> {
  const outfit = normalizeOutfitCode(outfitCode)
  const match = /^(\d[\dA-Za-z_-]{0,31})\.(png|webp)$/.exec(name)
  if (
    (outfitCode !== null && !outfit) ||
    !match ||
    !(data instanceof Uint8Array) ||
    data.byteLength > 80 * 1024 * 1024
  )
    throw new Error('Invalid production export file')
  const folder = await realpath(root)
  let directory = folder
  const samePath = (a: string, b: string): boolean =>
    process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
  if (outfit) {
    const requestedDirectory = join(folder, outfit)
    await mkdir(requestedDirectory, { recursive: true })
    directory = await realpath(requestedDirectory)
    if (!samePath(dirname(directory), folder) || !samePath(directory, requestedDirectory))
      throw new Error('Export folder link is not allowed')
  }
  const format = await sharp(data, { limitInputPixels: 4096 * 4096 }).metadata()
  if (format.format !== match[2]) throw new Error('Unexpected export format')
  const destination = join(directory, name)
  const temporary = join(directory, '.' + randomUUID() + '.tmp')
  try {
    await writeFile(temporary, data, { flag: 'wx' })
    try {
      await link(temporary, destination)
    } catch (error) {
      // Removable drives may use a filesystem without hard links.
      if (
        !['ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EPERM'].includes(
          (error as NodeJS.ErrnoException).code ?? ''
        )
      )
        throw error
      await copyFile(temporary, destination, constants.COPYFILE_EXCL)
    }
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  } finally {
    await unlink(temporary).catch(() => {})
  }
}
