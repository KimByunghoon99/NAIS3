import type { RegionExample } from '@shared/region-preferences'

export type Device = 'webgpu' | 'wasm'
export type Point = { x: number; y: number; include: boolean }
export type RegionMask = { width: number; height: number; data: Uint8Array<ArrayBuffer> }
export type Suggestion = RegionMask & { features: number[] }
export const preferenceKey = 'region-assist.examples.v1'
type WorkerAnswer = ({ ok: true } & Suggestion) | { ok: false }

export function createRegionClient(): {
  suggest: (
    base64: string,
    points: Point[],
    examples?: RegionExample[],
    candidate?: number
  ) => Promise<{ mask: Suggestion; device: Device }>
  close: () => void
} {
  let worker: Worker | null = null
  let abortJob: (() => void) | undefined
  let closed = false
  let device: Device = 'gpu' in navigator ? 'webgpu' : 'wasm'
  const prepared = new Set<Device>()

  async function run(
    base64: string,
    points: Point[],
    examples?: RegionExample[],
    candidate?: number
  ): Promise<Suggestion> {
    if (!prepared.has(device)) {
      await window.nais.invoke('models:prepareRegion', { device })
      prepared.add(device)
    }
    if (closed) throw new Error('Region client closed')
    worker ??= new Worker(new URL('./region-assist.worker.ts', import.meta.url), { type: 'module' })
    const instance = worker
    return new Promise<Suggestion>((resolve, reject) => {
      const clean = (): void => {
        clearTimeout(timer)
        abortJob = undefined
      }
      const stop = (): void => {
        clean()
        instance.terminate()
        if (worker === instance) worker = null
        reject(new Error('Region inference interrupted'))
      }
      const timer = setTimeout(stop, 60000)
      abortJob = stop
      instance.onmessage = (event: MessageEvent<WorkerAnswer>) => {
        clean()
        if (event.data.ok) resolve(event.data)
        else reject(new Error('Region inference failed'))
      }
      instance.onerror = stop
      instance.postMessage({ device, base64, points, examples, candidate })
    })
  }

  return {
    async suggest(base64, points, examples, candidate) {
      try {
        return { mask: await run(base64, points, examples, candidate), device }
      } catch (error) {
        if (device === 'wasm' || closed) throw error
        device = 'wasm'
        return { mask: await run(base64, points, examples, candidate), device }
      }
    },
    close() {
      closed = true
      abortJob?.()
      worker?.terminate()
      worker = null
    }
  }
}
