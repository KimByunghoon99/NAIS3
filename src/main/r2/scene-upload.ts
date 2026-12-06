import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { readFile } from 'fs/promises'
import { getDb } from '../db'
import { getMemoryImage, isMemoryPath } from '../images/storage'
import sharp from '../sharp'
import { sceneAssetFileNames } from '../../shared/scene-assets'
import {
  readR2Destination,
  r2ObjectKey,
  r2PublicUrl,
  type R2AssetResult,
  type R2Credentials,
  type R2Destination
} from '../../shared/r2-assets'
import type { IpcInvokeMap } from '../../shared/types'

const sessions = new Map<string, R2Credentials>()

export function getR2SessionStatus(account: string): boolean {
  return sessions.has(account)
}

function decodeCredentials(credentials: R2Credentials | undefined): R2Credentials | undefined {
  if (
    !credentials ||
    typeof credentials.accessKeyId !== 'string' ||
    typeof credentials.secretAccessKey !== 'string'
  )
    return undefined
  const accessKeyId = credentials.accessKeyId.trim()
  const secretAccessKey = credentials.secretAccessKey.trim()
  if (!accessKeyId || !secretAccessKey || accessKeyId.length > 150 || secretAccessKey.length > 256)
    return undefined
  return { accessKeyId, secretAccessKey }
}

export async function putR2Asset(
  send: (command: PutObjectCommand) => Promise<unknown>,
  destination: R2Destination,
  key: string,
  data: Uint8Array
): Promise<R2AssetResult> {
  try {
    await send(
      new PutObjectCommand({
        Bucket: destination.bucket,
        Key: key,
        Body: data,
        ContentType: 'image/webp',
        IfNoneMatch: '*'
      })
    )
    return { key, status: 'uploaded', publicUrl: r2PublicUrl(destination, key) }
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode
    return { key, status: status === 412 ? 'exists' : 'failed' }
  }
}

export async function uploadR2SceneAssets(
  request: IpcInvokeMap['r2:uploadSceneAssets']['req']
): Promise<IpcInvokeMap['r2:uploadSceneAssets']['res']> {
  const destination = readR2Destination(request.destination)
  if (!destination) return { results: [], error: 'invalidDestination' }
  const provided = decodeCredentials(request.credentials)
  const credentials = provided ?? sessions.get(destination.account)
  if (!credentials) return { results: [], error: 'missingCredentials' }
  const db = getDb()
  const scene = db
    .prepare('SELECT asset_code FROM gen_scenes WHERE id = ?')
    .get(request.sceneId) as { asset_code: string | null } | undefined
  const picks = db
    .prepare('SELECT file_path FROM images WHERE scene_id = ? AND favorite = 1 ORDER BY id ASC')
    .all(request.sceneId) as { file_path: string }[]
  const names = sceneAssetFileNames(scene?.asset_code, picks.length)
  if (!names || names.length === 0) return { results: [], error: 'nothingToUpload' }
  if (request.rememberSession && provided) sessions.set(destination.account, credentials)
  else if (!request.rememberSession) sessions.delete(destination.account)
  const client = new S3Client({
    endpoint: 'https://' + destination.account + '.r2.cloudflarestorage.com',
    region: 'auto',
    credentials,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 2
  })
  const results: R2AssetResult[] = []
  try {
    for (let i = 0; i < names.length; i++) {
      const key = r2ObjectKey(destination, names[i])
      try {
        const file = picks[i].file_path
        const bytes = isMemoryPath(file) ? getMemoryImage(file) : await readFile(file)
        if (!bytes) throw new Error('Image not found')
        const data = await sharp(bytes).webp({ quality: 90 }).toBuffer()
        results.push(
          await putR2Asset(
            (command) => client.send(command, { abortSignal: AbortSignal.timeout(30000) }),
            destination,
            key,
            data
          )
        )
      } catch {
        results.push({ key, status: 'failed' })
      }
    }
    return { results }
  } finally {
    client.destroy()
  }
}
