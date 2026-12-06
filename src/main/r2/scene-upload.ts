import {
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type ListObjectsV2CommandOutput
} from '@aws-sdk/client-s3'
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
import type { ArtifactState } from '../../shared/project-assets'
import type { IpcInvokeMap } from '../../shared/types'

const sessions = new Map<string, R2Credentials>()
const auditSessions = new Map<string, R2Credentials>()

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

function r2Client(destination: R2Destination, credentials: R2Credentials): S3Client {
  return new S3Client({
    endpoint: 'https://' + destination.account + '.r2.cloudflarestorage.com',
    region: 'auto',
    credentials,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 2
  })
}

export async function listR2AssetPresence(
  send: (command: ListObjectsV2Command) => Promise<ListObjectsV2CommandOutput>,
  destination: R2Destination,
  paths: readonly string[]
): Promise<{ items: { path: string; state: ArtifactState }[]; error?: 'readFailed' }> {
  const folders = new Map<string, string[]>()
  for (const path of new Set(paths)) {
    const folder = path.slice(0, path.lastIndexOf('/') + 1)
    const group = folders.get(folder)
    if (group) group.push(path)
    else folders.set(folder, [path])
  }
  const items: { path: string; state: ArtifactState }[] = []
  let error: 'readFailed' | undefined
  for (const [folder, paths] of folders) {
    const pending = new Map(paths.map((path) => [r2ObjectKey(destination, path), path]))
    let token: string | undefined
    try {
      for (let page = 0; page < 100; page++) {
        const result = await send(
          new ListObjectsV2Command({
            Bucket: destination.bucket,
            Prefix: r2ObjectKey(destination, folder),
            ContinuationToken: token
          })
        )
        for (const object of result.Contents ?? []) {
          if (!object.Key) continue
          const path = pending.get(object.Key)
          if (!path) continue
          pending.delete(object.Key)
          items.push({ path, state: 'ready' })
        }
        if (!pending.size) break
        if (!result.IsTruncated) {
          for (const path of pending.values()) items.push({ path, state: 'missing' })
          pending.clear()
          break
        }
        if (!result.NextContinuationToken || result.NextContinuationToken === token)
          throw new Error('Incomplete object listing')
        token = result.NextContinuationToken
      }
    } catch {
      error = 'readFailed'
    }
    if (pending.size) error = 'readFailed'
    for (const path of pending.values()) items.push({ path, state: 'unknown' })
  }
  return { items, error }
}

export async function checkR2ProjectAssets(
  request: IpcInvokeMap['r2:checkProjectAssets']['req']
): Promise<IpcInvokeMap['r2:checkProjectAssets']['res']> {
  const destination = readR2Destination(request.destination)
  if (
    !destination ||
    !Array.isArray(request.paths) ||
    request.paths.length > 20000 ||
    !request.paths.every(
      (path) =>
        typeof path === 'string' &&
        path.length <= 280 &&
        /^(?:[a-z0-9_-]+\/)+[0-9][a-z0-9_-]*\.webp$/i.test(path)
    )
  )
    return { items: [], error: 'invalidDestination' }
  const provided = decodeCredentials(request.credentials)
  const credentials =
    provided ?? auditSessions.get(destination.account) ?? sessions.get(destination.account)
  if (!credentials) return { items: [], error: 'missingCredentials' }
  if (request.rememberSession && provided) auditSessions.set(destination.account, provided)
  else if (!request.rememberSession) auditSessions.delete(destination.account)
  const client = r2Client(destination, credentials)
  try {
    return await listR2AssetPresence(
      (command) => client.send(command, { abortSignal: AbortSignal.timeout(15000) }),
      destination,
      request.paths
    )
  } finally {
    client.destroy()
  }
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
  const client = r2Client(destination, credentials)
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
