import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Article } from '@/lib/blog'
import TrailLandingPage from '@/app/page'
import robots from '@/app/robots'
import sitemap from '@/app/sitemap'
import BlogPage from '@/app/blog/page'
import ArticlePage, { dynamicParams, generateMetadata, generateStaticParams } from '@/app/blog/[slug]/page'

const blog = vi.hoisted(() => ({ articles: [] as unknown[] }))

vi.mock('@/lib/blog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/blog')>()),
  listArticles: () => blog.articles,
}))
vi.mock('@/lib/landing-tracker', () => ({ trackLandingCta: vi.fn(), trackLandingPageview: vi.fn() }))
vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('not found')
  },
}))

function article(overrides: Partial<Article> = {}): Article {
  return {
    slug: 'evening-review',
    title: 'An evening review',
    description: 'Three questions.',
    topic: 'Journaling',
    date: '2026-12-26',
    updated: null,
    draft: false,
    cover: { src: '/blog/evening-review/tent.jpg', width: 1600, height: 900, alt: 'A tent' },
    body: 'Hello **there**.',
    minutes: 3,
    ...overrides,
  }
}

const habits = article({ slug: 'small-habits', title: 'Small habits', topic: 'Habits', date: '2026-12-19', updated: '2026-12-24' })
const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

beforeEach(() => {
  blog.articles = [article(), habits]
})
afterEach(cleanup)

describe('/blog', () => {
  it('lists the articles in order, each linking to its page', () => {
    render(<BlogPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Blog' })).toBeTruthy()
    const links = within(screen.getByRole('main')).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['An evening review', '/blog/evening-review'],
      ['Small habits', '/blog/small-habits'],
    ])
    expect(screen.getByText('December 26, 2026 · 3 min read')).toBeTruthy()
  })

  it('says so when there is nothing yet', () => {
    blog.articles = []
    render(<BlogPage />)

    expect(screen.getByText('The first article is on its way.')).toBeTruthy()
  })
})

describe('/blog/[slug]', () => {
  it('shows the article, a way in and further reading', async () => {
    render(await ArticlePage(params('evening-review')))

    expect(screen.getByRole('heading', { level: 1, name: 'An evening review' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'A tent' })).toBeTruthy()
    expect(screen.getByText('there').tagName).toBe('STRONG')
    expect(screen.getByRole('link', { name: /All articles/ }).getAttribute('href')).toBe('/blog')
    expect(screen.getByRole('heading', { name: 'Keep reading' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Small habits' }).getAttribute('href')).toBe('/blog/small-habits')
    expect(screen.queryByText('Draft')).toBeNull()
  })

  it('leaves further reading out for a lone article, and says when it was updated', async () => {
    blog.articles = [habits]
    render(await ArticlePage(params('small-habits')))

    expect(screen.queryByRole('heading', { name: 'Keep reading' })).toBeNull()
    expect(screen.getByText(/Updated on December 24, 2026/)).toBeTruthy()
  })

  it('describes itself to search engines and shared links', async () => {
    const metadata = await generateMetadata(params('small-habits'))

    expect(metadata).toMatchObject({
      title: 'Small habits | LifeQuest',
      description: 'Three questions.',
      alternates: { canonical: 'https://uselifequest.com/blog/small-habits' },
      openGraph: {
        type: 'article',
        url: 'https://uselifequest.com/blog/small-habits',
        publishedTime: '2026-12-19',
        modifiedTime: '2026-12-24',
        images: [{ url: 'https://uselifequest.com/blog/evening-review/tent.jpg', width: 1600, height: 900 }],
      },
      twitter: { card: 'summary_large_image' },
    })
  })

  it('carries structured data that a title cannot break out of', async () => {
    blog.articles = [article({ title: 'A </script><b>title' })]
    const { container } = render(await ArticlePage(params('evening-review')))

    const raw = container.querySelector('script[type="application/ld+json"]')!.innerHTML
    expect(raw).not.toContain('<')
    expect(JSON.parse(raw)).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'A </script><b>title',
      datePublished: '2026-12-26',
      dateModified: '2026-12-26',
      mainEntityOfPage: 'https://uselifequest.com/blog/evening-review',
    })
  })

  it('marks a draft and keeps it out of search results', async () => {
    blog.articles = [article({ draft: true })]
    render(await ArticlePage(params('evening-review')))

    expect(screen.getByText('Draft')).toBeTruthy()
    expect((await generateMetadata(params('evening-review'))).robots).toEqual({ index: false })
  })

  it('exists only for known articles', async () => {
    expect(dynamicParams).toBe(false)
    expect(generateStaticParams()).toEqual([{ slug: 'evening-review' }, { slug: 'small-habits' }])
    await expect(ArticlePage(params('nope'))).rejects.toThrow('not found')
  })
})

describe('search engine files', () => {
  it('lists articles with the day they last changed', () => {
    // The prompt pages are covered by src/app/prompts/prompt-pages.test.tsx.
    const entries = sitemap().filter(({ url }) => !url.includes('/prompts'))

    expect(entries.map((entry) => entry.url)).toEqual([
      'https://uselifequest.com/',
      'https://uselifequest.com/privacy',
      'https://uselifequest.com/terms',
      'https://uselifequest.com/blog',
      'https://uselifequest.com/blog/evening-review',
      'https://uselifequest.com/blog/small-habits',
    ])
    expect(entries.slice(4).map((entry) => entry.lastModified)).toEqual(['2026-12-26', '2026-12-24'])
  })

  it('leaves the blog and drafts out while nothing is published', () => {
    blog.articles = [article({ draft: true })]

    expect(sitemap().some((entry) => entry.url.includes('/blog'))).toBe(false)
  })

  it('points crawlers to the sitemap and away from the API', () => {
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: '/api/' },
      sitemap: 'https://uselifequest.com/sitemap.xml',
    })
  })
})

describe('marketing links', () => {
  it('links the blog in header and footer once there is an article', () => {
    render(<TrailLandingPage />)
    expect(screen.getAllByRole('link', { name: 'Blog' }).map((link) => link.getAttribute('href'))).toEqual(['/blog', '/blog'])
    cleanup()

    blog.articles = []
    render(<TrailLandingPage />)
    expect(screen.queryByRole('link', { name: 'Blog' })).toBeNull()
  })

  it('leads from the blog back to the sections of the marketing page', () => {
    render(<BlogPage />)

    expect(screen.getByRole('link', { name: 'FAQ' }).getAttribute('href')).toBe('/#faq')
  })
})
