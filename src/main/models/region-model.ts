import { app } from 'electron'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { randomUUID } from 'crypto'

export type RegionDevice = 'webgpu' | 'wasm'
const MODEL = 'Xenova/slimsam-77-uniform'
const REVISION = 'd827ef090922d0c7b96fc6111908fb996ff3d1c1'
const CONFIG = ['config.json', 'preprocessor_config.json']
const GPU = ['onnx/vision_encoder.onnx', 'onnx/prompt_encoder_mask_decoder.onnx']
const CPU = [
  'onnx/vision_encoder_quantized.onnx',
  'onnx/prompt_encoder_mask_decoder_quantized.onnx'
]
const files = new Set([...CONFIG, ...GPU, ...CPU])
const downloads = new Map<string, Promise<void>>()

function modelPath(relative: string): string {
  return join(app.getPath('userData'), 'local-models', 'slimsam', REVISION, relative)
}

async function downloadModelFile(relative: string): Promise<void> {
  const target = modelPath(relative)
  if (
    await stat(target).then(
      (entry) => entry.isFile() && entry.size > 0,
      () => false
    )
  )
    return
  const existing = downloads.get(relative)
  if (existing) return existing
  const work = (async () => {
    const response = await fetch(
      'https://huggingface.co/' + MODEL + '/resolve/' + REVISION + '/' + relative,
      {
        signal: AbortSignal.timeout(120000)
      }
    )
    if (!response.ok || !response.body) throw new Error('Unable to download region model')
    const reader = response.body.getReader()
    const buffers: Uint8Array[] = []
    let size = 0
    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        size += chunk.value.byteLength
        if (size > 64 * 1024 * 1024) throw new Error('Region model file too large')
        buffers.push(chunk.value)
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
    if (size === 0) throw new Error('Empty region model file')
    await mkdir(dirname(target), { recursive: true })
    const temporary = target + '.' + randomUUID() + '.tmp'
    try {
      await writeFile(temporary, Buffer.concat(buffers), { flag: 'wx' })
      await rename(temporary, target)
    } finally {
      await unlink(temporary).catch(() => {})
    }
  })()
  downloads.set(relative, work)
  try {
    await work
  } finally {
    downloads.delete(relative)
  }
}

export async function prepareRegionModel(device: RegionDevice): Promise<void> {
  if (device !== 'webgpu' && device !== 'wasm') throw new Error('Unknown region model device')
  await Promise.all([...CONFIG, ...(device === 'webgpu' ? GPU : CPU)].map(downloadModelFile))
}

export async function handleRegionModelRequest(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const prefix = '/' + MODEL + '/'
  const relative = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : ''
  const headers = { 'access-control-allow-origin': '*' }
  if (
    url.hostname !== 'model' ||
    !files.has(relative) ||
    (request.method !== 'GET' && request.method !== 'HEAD')
  ) {
    return new Response(null, { status: 404, headers })
  }
  try {
    const data = await readFile(modelPath(relative))
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(data), {
      headers: {
        ...headers,
        'content-type': relative.endsWith('.json')
          ? 'application/json'
          : 'application/octet-stream',
        'content-length': String(data.length)
      }
    })
  } catch {
    return new Response(null, { status: 404, headers })
  }
}
