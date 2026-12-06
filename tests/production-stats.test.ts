import { expect, it } from 'vitest'
import { summarizeProduction } from '../src/shared/production-stats'

it('counts old images without metadata and groups new records by their saved style profile', () => {
  expect(
    summarizeProduction([
      { favorite: false, sceneId: 1, payloadJson: 'invalid json' },
      {
        favorite: true,
        sceneId: 1,
        payloadJson: JSON.stringify({
          model: 'V5',
          input: 'artist:sample',
          nais3: { artistProfileName: 'Portrait' }
        })
      },
      {
        favorite: false,
        sceneId: 2,
        payloadJson: JSON.stringify({ model: 'V5', input: 'artist:sample' })
      },
      {
        favorite: true,
        sceneId: 2,
        payloadJson: JSON.stringify({ model: 'V4.5', input: 'artist:sample' })
      }
    ])
  ).toEqual({
    generated: 4,
    picked: 2,
    scenesWithImages: 2,
    models: [
      { label: 'V5', generated: 2, picked: 1 },
      { label: 'V4.5', generated: 1, picked: 1 }
    ],
    artStyles: [
      { label: 'sample', generated: 2, picked: 1 },
      { label: 'Portrait', generated: 1, picked: 1 }
    ]
  })
})

it('averages only successful generations with recorded durations', () => {
  const rows = [1000, 3500, -1, undefined].map((generationMs) => ({
    favorite: false,
    sceneId: 1,
    payloadJson: JSON.stringify({ nais3: { generationMs } })
  }))
  expect(summarizeProduction(rows)).toMatchObject({
    generated: 4, averageGenerationMs: 2250, timedGenerations: 2
  })
})

it('sums estimated costs and counts valid zero-cost generations', () => {
  const rows = [0, 7, null, -2, 1.5].map((estimatedAnlas) => ({
    favorite: false,
    sceneId: 1,
    payloadJson: JSON.stringify({ nais3: { estimatedAnlas } })
  }))
  expect(summarizeProduction(rows)).toMatchObject({ estimatedAnlas: 7, pricedGenerations: 2 })
})
