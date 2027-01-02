import { describe, expect, it } from 'vitest'
import { entryExcerpt, type ExcerptResponse } from '@/lib/entry-excerpt'
import type { FieldType } from '@/lib/types'

function answer(
  field_type: FieldType,
  sort_order: number,
  value_text: string | null,
  value_json: unknown = null
): ExcerptResponse {
  return { value_text, value_json, template_fields: { field_type, sort_order } }
}

describe('entryExcerpt', () => {
  it('takes the first written answer in the order of the questions', () => {
    expect(
      entryExcerpt([
        answer('textarea', 3, 'Third'),
        answer('textarea', 1, '  '),
        answer('text', 2, ' Second '),
      ])
    ).toBe('Second')
  })

  it('passes over a mood and a choice', () => {
    expect(
      entryExcerpt([
        answer('mood', 1, 'good'),
        answer('select', 2, 'Work'),
        answer('text', 5, 'The first coffee'),
      ])
    ).toBe('The first coffee')
    expect(entryExcerpt([answer('mood', 1, 'good')])).toBeNull()
  })

  it('reads a diary text without its markup', () => {
    expect(entryExcerpt([answer('markdown', 1, '## Sunday\n\nA **long** walk')])).not.toMatch(/[#*]/)
  })

  it('reads the title of a learning, or its note without one', () => {
    expect(entryExcerpt([answer('learning', 1, null, { title: 'Start early', note: 'x' })])).toBe('Start early')
    expect(entryExcerpt([answer('learning', 1, null, { title: '', note: 'Less is more' })])).toBe('Less is more')
  })

  it('has nothing for an entry without a written answer', () => {
    expect(entryExcerpt([answer('slider', 1, null), answer('tasks', 2, null, [{ title: 'Call' }])])).toBeNull()
    expect(entryExcerpt([])).toBeNull()
    expect(entryExcerpt(undefined)).toBeNull()
  })
})
