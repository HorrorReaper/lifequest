import { describe, expect, it } from 'vitest'
import {
  INSIGHT_DEFAULT_FIELD_TYPES,
  fieldDefaultInsightType,
  isInsightDefaultFieldType,
  withDefaultInsightType,
} from '@/lib/insights'

describe('isInsightDefaultFieldType', () => {
  it('accepts exactly text, textarea and markdown', () => {
    expect([...INSIGHT_DEFAULT_FIELD_TYPES]).toEqual(['text', 'textarea', 'markdown'])
    for (const type of INSIGHT_DEFAULT_FIELD_TYPES) expect(isInsightDefaultFieldType(type)).toBe(true)
    for (const type of ['number', 'learning', 'select', 'heading']) {
      expect(isInsightDefaultFieldType(type)).toBe(false)
    }
  })
})

describe('fieldDefaultInsightType', () => {
  it('returns the stored type for each text-like field type', () => {
    expect(fieldDefaultInsightType({ field_type: 'text', config: { defaultInsightType: 'win' } })).toBe('win')
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: { defaultInsightType: 'problem' } })).toBe('problem')
    expect(fieldDefaultInsightType({ field_type: 'markdown', config: { defaultInsightType: 'idea' } })).toBe('idea')
  })

  it('returns null for other field types even with a stored value', () => {
    expect(fieldDefaultInsightType({ field_type: 'number', config: { defaultInsightType: 'win' } })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'learning', config: { defaultInsightType: 'learning' } })).toBeNull()
  })

  it('returns null for a missing key, an unknown value or a missing config', () => {
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: {} })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: { defaultInsightType: 'goal' } })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: null })).toBeNull()
    expect(fieldDefaultInsightType({ field_type: 'textarea', config: ['win'] })).toBeNull()
  })
})

describe('withDefaultInsightType', () => {
  it('sets the key and keeps every other key', () => {
    const config = { maxLength: 500 }
    expect(withDefaultInsightType(config, 'decision')).toEqual({ maxLength: 500, defaultInsightType: 'decision' })
    expect(config).toEqual({ maxLength: 500 })
  })

  it('removes the key for null instead of storing null', () => {
    const next = withDefaultInsightType({ maxLength: 500, defaultInsightType: 'win' }, null)
    expect(next).toEqual({ maxLength: 500 })
    expect('defaultInsightType' in next).toBe(false)
  })
})
