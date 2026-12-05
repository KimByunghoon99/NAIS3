import { describe, expect, it } from 'vitest'
import { applyPromptRules, findDuplicateTags } from '../src/shared/custom/prompt-rules'

describe('custom prompt rules', () => {
  const rule = { id: 'portrait', enabled: true, whenAll: ['upper body'], remove: ['shoes'] }
  it('removes exact matching tags without changing the input', () => {
    const input = 'upper body, shoes, shoe store'
    expect(applyPromptRules(input, [rule])).toEqual({
      prompt: 'upper body, shoe store', removed: ['shoes'], matchedRuleIds: ['portrait']
    })
  })
  it('preserves unmatched and disabled rules', () => {
    expect(applyPromptRules('shoes', [rule]).prompt).toBe('shoes')
    expect(applyPromptRules('upper body, shoes', [{ ...rule, enabled: false }]).prompt).toBe('upper body, shoes')
  })
  it('preserves weighted syntax', () => {
    const input = '1.2::upper body::, shoes'
    expect(applyPromptRules(input, [rule]).prompt).toBe(input)
  })
  it('detects normalized duplicate tags', () => {
    expect(findDuplicateTags('blue eyes, BLUE_EYES, shoes')).toEqual(['blue eyes'])
  })
})
