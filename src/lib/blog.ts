import 'server-only'

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { imageSize } from 'image-size'

/**
 * The blog's articles, read from `content/blog/<slug>.md`.
 *
 * Everything here runs while the site is built. An article with a mistake
 * throws and so stops the build, naming the file and the field
 * (docs/features/blog.md).
 */

export interface ArticleImage {
  src: string
  width: number
  height: number
}

export interface Article {
  slug: string
  title: string
  description: string
  topic: string
  /** YYYY-MM-DD */
  date: string
  updated: string | null
  draft: boolean
  cover: ArticleImage & { alt: string }
  /** Markdown */
  body: string
  /** Reading time */
  minutes: number
}

// Only read during the build, so the files need not travel with the server
// code. Without the hint Next would pack the whole project along with it.
const CONTENT_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), 'content', 'blog')
const PUBLIC_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public')
const DEFAULT_COVER = 'default-cover.png'
const WORDS_PER_MINUTE = 220

const FIELDS = ['title', 'description', 'topic', 'date', 'updated', 'cover', 'coverAlt', 'draft']
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const IMAGE_FILE = /^[\w-]+(\.[\w-]+)*\.(jpe?g|png|webp|avif)$/i

function fail(slug: string, problem: string): never {
  throw new Error(`content/blog/${slug}.md: ${problem}`)
}

/** Drafts show while developing and in Vercel previews, never on the live site. */
export function showDrafts(
  env: { NODE_ENV?: string; VERCEL_ENV?: string } = process.env
): boolean {
  return env.NODE_ENV === 'development' || env.VERCEL_ENV === 'preview'
}

function measure(file: string): { width: number; height: number } {
  const { width, height, orientation } = imageSize(readFileSync(/*turbopackIgnore: true*/ file))
  // Phone photos are often stored on their side; next/image turns them upright.
  return orientation && orientation >= 5 ? { width: height, height: width } : { width, height }
}

/** An image of an article, with its size so the text does not jump while it loads. */
export function articleImage(slug: string, file: string, publicDir = PUBLIC_DIR): ArticleImage {
  if (!IMAGE_FILE.test(file)) {
    fail(slug, `the image "${file}" has to be a jpg, png, webp or avif file in public/blog/${slug}/`)
  }
  const onDisk = path.join(/*turbopackIgnore: true*/ publicDir, 'blog', slug, file)
  if (!existsSync(/*turbopackIgnore: true*/ onDisk)) fail(slug, `the image "${file}" is missing in public/blog/${slug}/`)
  return { src: `/blog/${slug}/${file}`, ...measure(onDisk) }
}

/** YAML turns an unquoted date into a Date; a quoted one stays text. */
function dateKey(value: unknown): string | null {
  const key = value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString().slice(0, 10) : value
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
  const parsed = new Date(`${key}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(key) ? key : null
}

export function parseArticle(slug: string, source: string, publicDir = PUBLIC_DIR): Article {
  if (!SLUG.test(slug)) {
    fail(slug, 'the file name is the address, so it may only hold lower-case letters, digits and hyphens')
  }

  // The options object keeps gray-matter from caching a file it failed to read.
  const { data, content } = matter(source, {})

  const unknown = Object.keys(data).find((field) => !FIELDS.includes(field))
  if (unknown) fail(slug, `there is no field "${unknown}"`)

  const text = (field: string) => {
    const value: unknown = data[field]
    if (typeof value !== 'string' || !value.trim()) fail(slug, `"${field}" needs a text`)
    return (value as string).trim()
  }

  const date = dateKey(data.date)
  if (!date) fail(slug, '"date" needs a day like 2026-12-26')

  let updated: string | null = null
  if (data.updated !== undefined) {
    updated = dateKey(data.updated)
    if (!updated || updated < date) {
      fail(slug, '"updated" needs a day like 2026-12-26 that is not before "date"')
    }
  }

  if (data.draft !== undefined && typeof data.draft !== 'boolean') {
    fail(slug, '"draft" is either true or false')
  }

  const body = content.trim()
  if (!body) fail(slug, 'there is no text')

  let cover: Article['cover']
  if (data.cover === undefined) {
    cover = {
      src: `/blog/${DEFAULT_COVER}`,
      ...measure(path.join(/*turbopackIgnore: true*/ publicDir, 'blog', DEFAULT_COVER)),
      alt: '',
    }
  } else {
    const file = text('cover')
    if (!IMAGE_FILE.test(file) || !existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ publicDir, 'blog', slug, file))) {
      fail(slug, `"cover" names "${file}", which is no image in public/blog/${slug}/`)
    }
    cover = { ...articleImage(slug, file, publicDir), alt: text('coverAlt') }
  }

  return {
    slug,
    title: text('title'),
    description: text('description'),
    topic: text('topic'),
    date,
    updated,
    draft: data.draft === true,
    cover,
    body,
    minutes: Math.ceil(body.split(/\s+/).length / WORDS_PER_MINUTE),
  }
}

/** Every article to show, newest first. */
export function listArticles({
  dir = CONTENT_DIR,
  publicDir = PUBLIC_DIR,
  drafts = showDrafts(),
}: { dir?: string; publicDir?: string; drafts?: boolean } = {}): Article[] {
  if (!existsSync(/*turbopackIgnore: true*/ dir)) return []
  return readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((file) => file.endsWith('.md'))
    .map((file) => parseArticle(file.slice(0, -3), readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, file), 'utf8'), publicDir))
    .filter((article) => drafts || !article.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))
}

/** Up to two other articles: the same topic first, then the newest. */
export function furtherReading(article: Article, all: Article[]): Article[] {
  const others = all.filter((other) => other.slug !== article.slug)
  return [
    ...others.filter((other) => other.topic === article.topic),
    ...others.filter((other) => other.topic !== article.topic),
  ].slice(0, 2)
}
