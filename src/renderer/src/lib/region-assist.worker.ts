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

type Device = 'webgpu' | 'wasm'
interface RegionJob {
  device: Device
  base64: string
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

async function suggest(
  job: RegionJob
): Promise<{ width: number; height: number; data: Uint8Array<ArrayBuffer> }> {
  const { model, processor } = await load(job.device)
  const image = await RawImage.fromBlob(new Blob([base64ToBytes(job.base64)]))
  const points = job.points.map(({ x, y }) => [
    Math.max(0, Math.min(image.width - 1, Math.round(x * image.width))),
    Math.max(0, Math.min(image.height - 1, Math.round(y * image.height)))
  ])
  const inputs = await processor(image, {
    input_points: [points],
    input_labels: [job.points.map((point) => (point.include ? 1 : 0))]
  })
  const output = (await model(inputs)) as { pred_masks: Tensor; iou_scores: Tensor }
  const masks = (await processor.post_process_masks(
    output.pred_masks,
    inputs.original_sizes,
    inputs.reshaped_input_sizes
  )) as Tensor[]
  const selected = bestMask(output.iou_scores.data as ArrayLike<number>)
  const size = image.width * image.height
  const offset = selected * size
  const tensor = masks[0]?.data as ArrayLike<number> | undefined
  if (!tensor || tensor.length < offset + size) throw new Error('Invalid region mask result')
  const data = new Uint8Array(size)
  for (let i = 0; i < size; i++) if (tensor[offset + i]) data[i] = 1
  return { width: image.width, height: image.height, data }
}

self.onmessage = (event: MessageEvent<RegionJob>) => {
  void suggest(event.data).then(
    (result) => self.postMessage({ ok: true, ...result }, { transfer: [result.data.buffer] }),
    () => self.postMessage({ ok: false })
  )
}
