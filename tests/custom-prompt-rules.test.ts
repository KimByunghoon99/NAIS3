import { describe, expect, it } from 'vitest'
import {
  applyPromptRules,
  findDuplicateTags,
  inspectDuplicateTags,
  inspectPromptTags
} from '../src/shared/custom/prompt-rules'

describe('custom prompt rules', () => {
  const rule = { id: 'portrait', enabled: true, whenAll: ['upper body'], remove: ['shoes'] }
  it('removes exact matching tags without changing the input', () => {
    const input = 'upper body, shoes, shoe store'
    expect(applyPromptRules(input, [rule])).toEqual({
      prompt: 'upper body, shoe store',
      removed: ['shoes'],
      matchedRuleIds: ['portrait']
    })
  })
  it('preserves unmatched and disabled rules', () => {
    expect(applyPromptRules('shoes', [rule]).prompt).toBe('shoes')
    expect(applyPromptRules('upper body, shoes', [{ ...rule, enabled: false }]).prompt).toBe(
      'upper body, shoes'
    )
  })
  it('matches a weighted tag without changing its weight or neighboring syntax', () => {
    const input = '1.2::upper body::, [-3::shoes::], {city, street}, artist:Alice'
    expect(applyPromptRules(input, [rule])).toEqual({
      prompt: '1.2::upper body::, {city, street}, artist:Alice',
      removed: ['[-3::shoes::]'],
      matchedRuleIds: ['portrait']
    })
  })

  it('does not rewrite multi-tag weight groups or malformed input', () => {
    const group = 'upper body, 1.2::shoes, sandals::'
    expect(applyPromptRules(group, [rule]).prompt).toBe(group)
    for (const input of ['{upper body], shoes', '1.2::upper body, shoes', '<scene>, shoes']) {
      expect(applyPromptRules(input, [rule]).prompt).toBe(input)
      expect(inspectDuplicateTags(input)).toBeNull()
    }
  })

  it('flags duplicate text across weights without removing either copy', () => {
    const input = 'blue eyes, 1.2::BLUE_EYES::, [socks], {socks}, (city, street)'
    expect(findDuplicateTags(input)).toEqual(['blue eyes', 'socks'])
  })
  it('detects normalized duplicate tags', () => {
    expect(findDuplicateTags('blue eyes, BLUE_EYES, shoes')).toEqual(['blue eyes'])
  })

  it('flags semantic conflicts but treats eye aliases as alternatives for the same tag', () => {
    expect(inspectPromptTags('eyes closed, closed eyes')?.conflicts).toEqual([])
    expect(inspectPromptTags('eyes closed, 1.2::open eyes::, solo, 2girls')?.conflicts).toEqual([
      ['eyes closed', 'open eyes'],
      ['solo', '2girls']
    ])
  })
})
