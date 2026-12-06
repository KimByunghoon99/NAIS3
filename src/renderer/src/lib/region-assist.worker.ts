import {
  AutoProcessor,
  RawImage,
  SamModel,
  env,
  SamProcessor,
  type Tensor
} from '@huggingface/transformers'
import wasmAsset from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import moduleAsset from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import { base64ToBytes } from './decode-image'

import {
  inferRegionPreference,
  validRegionFeatures,
  type RegionExample
} from '@shared/region-preferences'

type Device = 'webgpu' | 'wasm'
interface RegionJob {
  device: Device
  base64: string
  examples?: RegionExample[]
  candidate?: number
  points: { x: number; y: number; include: boolean }[]
}

const modelId = 'Xenova/slimsam-77-uniform'
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = 'nais-mask-model://model/'
env.useBrowserCache = false
if (env.backends.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1
  env.backends.onnx.wasm.proxy = false
  env.backends.onnx.wasm.wasmPaths = {
    wasm: new URL(wasmAsset, self.location.href).href,
    mjs: new URL(moduleAsset, self.location.href).href
  }
}

const sessions = new Map<Device, Promise<{ model: SamModel; processor: SamProcessor }>>()

function load(device: Device): Promise<{ model: SamModel; processor: SamProcessor }> {
  const existing = sessions.get(device)
  if (existing) return existing
  const pending = Promise.all([
    SamModel.from_pretrained(modelId, { device, dtype: device === 'webgpu' ? 'fp32' : 'q8' }),
    AutoProcessor.from_pretrained(modelId)
  ]).then(([model, processor]) => {
    if (!(model instanceof SamModel) || !(processor instanceof SamProcessor))
      throw new Error('Unsupported model')
    return { model, processor }
  })
  sessions.set(device, pending)
  void pending.catch(() => sessions.delete(device))
  return pending
}

function bestMask(scores: ArrayLike<number>): number {
  let best = 0
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > scores[best]) best = i
  }
  return best
}

function poolFeatures(
  tensor: Tensor,
  mask: Uint8Array,
  width: number,
  height: number,
  resized: number[],
  padded: readonly number[]
): number[] {
  const [, channels, rows, columns] = tensor.dims
  const area = rows * columns
  const features = Array<number>(channels).fill(0)
  const values = tensor.data as ArrayLike<number>
  let count = 0
  for (let y = 0; y < rows; y++) {
    const py = ((y + 0.5) * padded[2]) / rows / resized[0]
    if (py >= 1) break
    for (let x = 0; x < columns; x++) {
      const px = ((x + 0.5) * padded[3]) / columns / resized[1]
      if (px >= 1) break
      if (!mask[Math.floor(py * height) * width + Math.floor(px * width)]) continue
      count++
      const offset = y * columns + x
      for (let c = 0; c < channels; c++) features[c] += values[c * area + offset]
    }
  }
  return count ? features.map((value) => value / count) : []
}

type Embeddings = Awaited<ReturnType<SamModel['get_image_embeddings']>>
let activeImage:
  { device: Device; base64: string; image: RawImage; embeddings?: Embeddings } | undefined

async function suggest(
  job: RegionJob
): Promise<{ width: number; height: number; data: Uint8Array<ArrayBuffer>; features: number[] }> {
  const { model, processor } = await load(job.device)
  if (activeImage?.device !== job.device || activeImage.base64 !== job.base64) {
    activeImage?.embeddings?.image_embeddings.dispose()
    activeImage?.embeddings?.image_positional_embeddings.dispose()
    activeImage = undefined
    const image = await RawImage.fromBlob(new Blob([base64ToBytes(job.base64)]))
    activeImage = { device: job.device, base64: job.base64, image }
  }
  const cached = activeImage
  const { image } = cached
  const gridPoints = [0.17, 0.5, 0.83].flatMap((y) =>
    [0.17, 0.5, 0.83].map((x) => [{ x, y, include: true }])
  )
  const cues = job.examples ? gridPoints : [job.points]
  const combined = new Uint8Array(image.width * image.height)
  for (const cue of cues) {
    const points = cue.map(({ x, y }) => [
      Math.max(0, Math.min(image.width - 1, Math.round(x * image.width))),
      Math.max(0, Math.min(image.height - 1, Math.round(y * image.height)))
    ])
    const inputs = await processor(image, {
      input_points: [points],
      input_labels: [cue.map((point) => (point.include ? 1 : 0))]
    })
    cached.embeddings ??= await model.get_image_embeddings(inputs)
    const proposal = await findRegion(
      model,
      processor,
      inputs,
      cached.embeddings,
      image,
      job.examples ? undefined : job.candidate
    )
    if (!job.examples) return proposal
    // Ignore near-full-image proposals, which are usually the canvas or background.
    const covered = proposal.data.reduce((count, pixel) => count + pixel, 0)
    if (
      covered < combined.length * 0.9 &&
      validRegionFeatures(proposal.features) &&
      inferRegionPreference(proposal.features, job.examples) === 'cover'
    ) {
      for (let i = 0; i < combined.length; i++) combined[i] |= proposal.data[i]
    }
  }
  return { width: image.width, height: image.height, data: combined, features: [] }
}

async function findRegion(
  model: SamModel,
  processor: SamProcessor,
  inputs: Awaited<ReturnType<SamProcessor['_call']>>,
  embeddings: Awaited<ReturnType<SamModel['get_image_embeddings']>>,
  image: RawImage,
  candidate?: number
): Promise<{ width: number; height: number; data: Uint8Array<ArrayBuffer>; features: number[] }> {
  const output = (await model({ ...inputs, ...embeddings })) as {
    pred_masks: Tensor
    iou_scores: Tensor
  }
  const masks = (await processor.post_process_masks(
    output.pred_masks,
    inputs.original_sizes,
    inputs.reshaped_input_sizes
  )) as Tensor[]
  const scores = output.iou_scores.data as ArrayLike<number>
  const selected =
    candidate !== undefined && candidate >= 0 && candidate < scores.length
      ? candidate
      : bestMask(scores)
  const size = image.width * image.height
  const offset = selected * size
  const tensor = masks[0]?.data as ArrayLike<number> | undefined
  if (!tensor || tensor.length < offset + size) throw new Error('Invalid region mask result')
  const data = new Uint8Array(size)
  for (let i = 0; i < size; i++) if (tensor[offset + i]) data[i] = 1
  const features = poolFeatures(
    embeddings.image_embeddings,
    data,
    image.width,
    image.height,
    inputs.reshaped_input_sizes[0],
    inputs.pixel_values.dims
  )
  return { width: image.width, height: image.height, data, features }
}

self.onmessage = (event: MessageEvent<RegionJob>) => {
  void suggest(event.data).then(
    (result) => self.postMessage({ ok: true, ...result }, { transfer: [result.data.buffer] }),
    () => self.postMessage({ ok: false })
  )
}
