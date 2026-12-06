import { expect, it, vi } from 'vitest'
import type { PutObjectCommand } from '@aws-sdk/client-s3'
import { putR2Asset } from '../src/main/r2/scene-upload'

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
