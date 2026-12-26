// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  articleImage,
  furtherReading,
  listArticles,
  parseArticle,
  showDrafts,
  type Article,
} from '@/lib/blog'

// A 1x1 PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

let root: string
let dir: string
let publicDir: string

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'blog-'))
  dir = path.join(root, 'content')
  publicDir = path.join(root, 'public')
  mkdirSync(dir)
  mkdirSync(path.join(publicDir, 'blog', 'evening-review'), { recursive: true })
  writeFileSync(path.join(publicDir, 'blog', 'default-cover.png'), PIXEL)
  writeFileSync(path.join(publicDir, 'blog', 'evening-review', 'tent.png'), PIXEL)
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const FIELDS: Record<string, string> = {
  title: 'An evening review',
  description: 'Three questions.',
  date: '2026-12-26',
  topic: 'Journaling',
}

function source(fields: Record<string, string | null> = {}, body = 'Hello there.') {
  const lines = Object.entries({ ...FIELDS, ...fields })
    .filter(([, value]) => value !== null)
    .map(([key, value]) => `${key}: ${value}`)
  return `---\n${lines.join('\n')}\n---\n\n${body}\n`
}

const parse = (fields: Record<string, string | null> = {}, body?: string, slug = 'evening-review') =>
  parseArticle(slug, source(fields, body), publicDir)

describe('parseArticle', () => {
  it('reads an article', () => {
    expect(parse({ updated: '2026-12-28', cover: 'tent.png', coverAlt: 'A tent' })).toEqual({
      slug: 'evening-review',
      title: 'An evening review',
      description: 'Three questions.',
      topic: 'Journaling',
      date: '2026-12-26',
      updated: '2026-12-28',
      draft: false,
      cover: { src: '/blog/evening-review/tent.png', width: 1, height: 1, alt: 'A tent' },
      body: 'Hello there.',
      minutes: 1,
    })
  })

  it('uses the default cover without one of its own', () => {
    expect(parse().cover).toEqual({ src: '/blog/default-cover.png', width: 1, height: 1, alt: '' })
  })

  it('takes a quoted date as well', () => {
    expect(parse({ date: '"2026-12-26"' }).date).toBe('2026-12-26')
  })

  it('rounds the reading time up', () => {
    expect(parse({}, Array(220).fill('word').join(' ')).minutes).toBe(1)
    expect(parse({}, Array(221).fill('word').join(' ')).minutes).toBe(2)
  })

  it.each([
    ['title', { title: null }],
    ['description', { description: '""' }],
    ['topic', { topic: null }],
    ['date', { date: null }],
    ['date', { date: 'soon' }],
    ['date', { date: '"2026-02-30"' }],
    ['updated', { updated: '2026-12-01' }],
    ['cover', { cover: 'missing.png', coverAlt: 'Gone' }],
    ['cover', { cover: '../default-cover.png', coverAlt: 'Elsewhere' }],
    ['coverAlt', { cover: 'tent.png' }],
    ['draft', { draft: 'maybe' }],
    ['coverAtl', { coverAtl: 'A typo' }],
  ])('names the file and the field when "%s" is wrong', (field, fields) => {
    expect(() => parse(fields)).toThrow(
      new RegExp(`content/blog/evening-review\\.md: .*"${field}"`)
    )
  })

  it('refuses a file name that is no clean address', () => {
    expect(() => parse({}, undefined, 'Evening Review')).toThrow(/Evening Review\.md: .*file name/)
  })

  it('refuses an article without text', () => {
    expect(() => parse({}, ' ')).toThrow(/evening-review\.md: .*no text/)
  })
})

describe('articleImage', () => {
  it('names a missing image and its article', () => {
    expect(() => articleImage('evening-review', 'gone.jpg', publicDir)).toThrow(
      /content\/blog\/evening-review\.md: .*gone\.jpg/
    )
  })

  it('refuses images from elsewhere', () => {
    expect(() => articleImage('evening-review', 'https://example.com/a.jpg', publicDir)).toThrow(
      /public\/blog\/evening-review/
    )
  })
})

describe('listArticles', () => {
  beforeEach(() => {
    writeFileSync(path.join(dir, 'old.md'), source({ date: '2026-01-01' }))
    writeFileSync(path.join(dir, 'new.md'), source({ date: '2026-12-01' }))
    writeFileSync(path.join(dir, 'hidden.md'), source({ date: '2026-12-20', draft: 'true' }))
    writeFileSync(path.join(dir, 'notes.txt'), 'not an article')
  })

  const slugs = (drafts: boolean) =>
    listArticles({ dir, publicDir, drafts }).map((article) => article.slug)

  it('lists published articles, newest first', () => {
    expect(slugs(false)).toEqual(['new', 'old'])
  })

  it('includes drafts only when asked to', () => {
    expect(slugs(true)).toEqual(['hidden', 'new', 'old'])
  })

  it('is empty without the folder', () => {
    expect(listArticles({ dir: path.join(root, 'nowhere'), publicDir })).toEqual([])
  })
})

describe('showDrafts', () => {
  it('shows them in development and Vercel previews only', () => {
    expect(showDrafts({ NODE_ENV: 'development' })).toBe(true)
    expect(showDrafts({ NODE_ENV: 'production', VERCEL_ENV: 'preview' })).toBe(true)
    expect(showDrafts({ NODE_ENV: 'production', VERCEL_ENV: 'production' })).toBe(false)
    expect(showDrafts({ NODE_ENV: 'production' })).toBe(false)
  })
})

describe('furtherReading', () => {
  const article = (slug: string, topic: string) => ({ slug, topic }) as Article

  it('offers two others, the same topic first', () => {
    const all = [article('a', 'Habits'), article('b', 'Planning'), article('c', 'Habits'), article('d', 'Planning')]

    expect(furtherReading(all[3], all).map((other) => other.slug)).toEqual(['b', 'a'])
    expect(furtherReading(all[0], [all[0]])).toEqual([])
  })
})
