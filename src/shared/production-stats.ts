import { extractArtists } from './search-extract'

export interface ProductionImageRow {
  favorite: boolean
  sceneId: number | null
  payloadJson: string | null
}

export interface ProductionGroup {
  label: string
  generated: number
  picked: number
}

export interface ProductionStats {
  generated: number
  picked: number
  scenesWithImages: number
  averageGenerationMs?: number
  timedGenerations?: number
  estimatedAnlas?: number
  pricedGenerations?: number
  models: ProductionGroup[]
  artStyles: ProductionGroup[]
}

function increment(groups: Map<string, ProductionGroup>, label: string, favorite: boolean): void {
  const existing = groups.get(label)
  if (existing) {
    existing.generated++
    if (favorite) existing.picked++
  } else groups.set(label, { label, generated: 1, picked: favorite ? 1 : 0 })
}

export function summarizeProduction(rows: Iterable<ProductionImageRow>): ProductionStats {
  let generated = 0
  let picked = 0
  let duration = 0
  let timed = 0
  let estimatedAnlas = 0
  let pricedGenerations = 0
  const scenes = new Set<number>()
  const models = new Map<string, ProductionGroup>()
  const artStyles = new Map<string, ProductionGroup>()

  for (const item of rows) {
    generated++
    if (item.favorite) picked++
    if (item.sceneId !== null) scenes.add(item.sceneId)
    try {
      const payload = JSON.parse(item.payloadJson ?? '')
      const cost = payload?.nais3?.estimatedAnlas
      if (typeof cost === 'number' && Number.isSafeInteger(cost) && cost >= 0) {
        estimatedAnlas += cost
        pricedGenerations++
      }
      const ms = payload?.nais3?.generationMs
      if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) {
        duration += ms
        timed++
      }
      if (typeof payload?.model === 'string') increment(models, payload.model, item.favorite)
      const source = payload?.nais3?.artistProfileName
      const prompt = payload?.parameters?.v4_prompt?.caption?.base_caption ?? payload?.input
      const fallback = typeof prompt === 'string' ? extractArtists([prompt]).join(' + ') : ''
      const style = typeof source === 'string' && source.trim() ? source.trim() : fallback
      if (style) increment(artStyles, style, item.favorite)
    } catch {
      // A valid image without metadata contributes to the totals but not model or style breakdowns.
    }
  }

  const sorted = (groups: Map<string, ProductionGroup>) =>
    [...groups.values()].sort((a, b) => b.generated - a.generated || a.label.localeCompare(b.label))
  return {
    generated,
    picked,
    scenesWithImages: scenes.size,
    ...(pricedGenerations ? { estimatedAnlas, pricedGenerations } : {}),
    ...(timed ? { averageGenerationMs: Math.round(duration / timed), timedGenerations: timed } : {}),
    models: sorted(models),
    artStyles: sorted(artStyles)
  }
}
