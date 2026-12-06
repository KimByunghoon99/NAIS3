import { expect, it } from 'vitest'
import { processWildcards } from '../src/main/fragments/processor'
import { buildFragmentCombination } from '../src/shared/fragment-path'

it('expands saved combinations and selects one fragment from a saved variant group', () => {
  const folders = [{ id: 1, name: 'Scene', collapsed: false, color: null }]
  const items = [
    { id: 1, name: 'Snow', content: 'snow', folderId: 1 },
    { id: 2, name: 'Forest', content: 'forest', folderId: null }
  ]
  const lines = new Map([['scene/snow', ['snow']], ['forest', ['forest']]])
  const source = { getLines: (path: string) => lines.get(path) ?? null }
  const combined = buildFragmentCombination([2, 1], items, folders)
  const variants = buildFragmentCombination([2, 1], items, folders, true)
  expect(combined).toBe('<forest>, <scene/snow>')
  expect(variants).toBe('<forest>\n<scene/snow>')
  lines.set('combo', combined!.split('\n'))
  lines.set('alternatives', variants!.split('\n'))
  expect(processWildcards('<combo>', source, () => 0)).toBe('forest, snow')
  expect(processWildcards('<alternatives>', source, () => 0.99)).toBe('snow')
})
