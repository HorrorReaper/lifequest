import { describe, expect, it } from 'vitest'
import { buildBodyBlocks, buildPageProperties } from './properties'
import type { NotionInsight, NotionProperty } from './types'

const insight: NotionInsight = {
  entryId: 'e1',
  fieldId: 'f1',
  type: 'idea',
  title: 'Weekly review',
  body: 'Do a weekly review',
  date: '2026-12-10',
  tags: ['habits, routines', 'focus', 'focus'],
  link: 'https://uselifequest.com/journal/e1',
}

const schema: NotionProperty[] = [
  { id: 'title', name: 'Name', type: 'title' },
  { id: 'k', name: 'Kind', type: 'select' },
  { id: 'd', name: 'When', type: 'date' },
  { id: 't', name: 'Topics', type: 'multi_select' },
  { id: 'u', name: 'Source', type: 'url' },
]

describe('buildPageProperties', () => {
  it('fills every mapped column by property id', () => {
    const { properties, skipped } = buildPageProperties(insight, { type: 'k', date: 'd', tags: 't', link: 'u' }, schema)
    expect(skipped).toEqual([])
    expect(properties).toEqual({
      title: { title: [{ type: 'text', text: { content: 'Weekly review' } }] },
      k: { select: { name: 'Idea' } },
      d: { date: { start: '2026-12-10' } },
      t: { multi_select: [{ name: 'habits routines' }, { name: 'focus' }] },
      u: { url: 'https://uselifequest.com/journal/e1' },
    })
  })

  it('cuts each tag to 100 characters, then drops duplicates', () => {
    const long = `${'a'.repeat(99)} tail`
    const { properties } = buildPageProperties(
      { ...insight, tags: [long, `${'a'.repeat(99)}  other`, 'b'.repeat(150)] },
      { type: null, date: null, tags: 't', link: null },
      schema
    )
    const names = (properties.t as { multi_select: { name: string }[] }).multi_select.map((option) => option.name)
    // "a"×99 + " tail" cuts to "a"×99 + " ", which loses its trailing space.
    expect(names).toEqual(['a'.repeat(99), 'b'.repeat(100)])
    expect(names.every((name) => name.length <= 100)).toBe(true)
  })

  it('does not cut an emoji in half at the 100-character limit', () => {
    const { properties } = buildPageProperties(
      { ...insight, tags: [`${'a'.repeat(99)}🌱`] },
      { type: null, date: null, tags: 't', link: null },
      schema
    )
    expect(properties.t).toEqual({ multi_select: [{ name: 'a'.repeat(99) }] })
  })

  it('leaves out fields set to "don\'t send"', () => {
    const { properties } = buildPageProperties(insight, { type: null, date: null, tags: null, link: null }, schema)
    expect(Object.keys(properties)).toEqual(['title'])
  })

  it('skips a mapped column that is gone or has the wrong type', () => {
    const { properties, skipped } = buildPageProperties(insight, { type: 'gone', date: 'k', tags: null, link: null }, schema)
    expect(skipped).toEqual(['type', 'date'])
    expect(Object.keys(properties)).toEqual(['title'])
  })

  it('throws without a title column', () => {
    expect(() => buildPageProperties(insight, { type: null, date: null, tags: null, link: null }, [])).toThrow(
      'The Notion database has no title column.'
    )
  })
})

describe('buildBodyBlocks', () => {
  it('splits the text into paragraphs of at most 2000 characters', () => {
    const blocks = buildBodyBlocks('a'.repeat(4500)) as { paragraph: { rich_text: { text: { content: string } }[] } }[]
    expect(blocks.map((block) => block.paragraph.rich_text[0].text.content.length)).toEqual([2000, 2000, 500])
  })

  it('returns nothing for empty text', () => {
    expect(buildBodyBlocks('  ')).toEqual([])
  })
})
