import { expect, it, vi } from 'vitest'
import type { ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { listR2AssetPresence, putR2Asset } from '../src/main/r2/scene-upload'

vi.mock('electron', () => ({ app: {}, BrowserWindow: {}, dialog: {}, safeStorage: {} }))

it('makes every object upload conditional and reports an occupied key without retrying as overwrite', async () => {
  const destination = {
    account: 'a'.repeat(32),
    bucket: 'test-assets',
    prefix: 'WORK/C01/N1',
    publicBase: 'https://images.example.com'
  }
  const key = 'WORK/C01/N1/01A.webp'
  const body = new Uint8Array([1, 2, 3])
  const send = vi.fn(async (command: PutObjectCommand) => {
    expect(command.input).toMatchObject({
      Bucket: 'test-assets',
      Key: key,
      ContentType: 'image/webp',
      IfNoneMatch: '*',
      Body: body
    })
    throw { $metadata: { httpStatusCode: 412 } }
  })
  expect(await putR2Asset(send, destination, key, body)).toEqual({ key, status: 'exists' })
  expect(send).toHaveBeenCalledTimes(1)
})

it('checks exact outfit keys over multiple pages and preserves unknown results on errors', async () => {
  const destination = {
    account: 'a'.repeat(32),
    bucket: 'test-assets',
    prefix: 'WORK',
    publicBase: ''
  }
  const send = vi.fn(async (command: ListObjectsV2Command) => {
    if (command.input.Prefix === 'WORK/N2/') throw new Error('Forbidden')
    expect(command.input.Bucket).toBe('test-assets')
    if (!command.input.ContinuationToken) {
      return {
        Contents: [{ Key: 'WORK/N1/1.webp' }],
        IsTruncated: true,
        NextContinuationToken: 'p2',
        $metadata: {}
      }
    }
    expect(command.input.ContinuationToken).toBe('p2')
    return { Contents: [{ Key: 'WORK/N1/2.webp' }], IsTruncated: false, $metadata: {} }
  })
  const result = await listR2AssetPresence(send, destination, [
    'N1/1.webp',
    'N1/2.webp',
    'N1/3.webp',
    'N2/1.webp'
  ])
  expect(result).toEqual({
    error: 'readFailed',
    items: [
      { path: 'N1/1.webp', state: 'ready' },
      { path: 'N1/2.webp', state: 'ready' },
      { path: 'N1/3.webp', state: 'missing' },
      { path: 'N2/1.webp', state: 'unknown' }
    ]
  })
})
