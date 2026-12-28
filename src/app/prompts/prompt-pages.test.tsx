import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import PublicPromptsPage from '@/app/prompts/page'
import PublicPromptCategoryPage, {
  dynamicParams,
  generateMetadata,
  generateStaticParams,
} from '@/app/prompts/[category]/page'
import sitemap from '@/app/sitemap'
import { PROMPT_CATEGORIES } from '@/lib/prompts/categories'
import { promptsIn } from '@/lib/prompts/library'

vi.mock('@/lib/blog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/blog')>()),
  listArticles: () => [],
}))
vi.mock('@/lib/landing-tracker', () => ({ trackLandingCta: vi.fn(), trackLandingPageview: vi.fn() }))
vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('not found')
  },
}))

const params = (category: string) => ({ params: Promise.resolve({ category }) })

afterEach(cleanup)

describe('/prompts', () => {
  it('links every topic', () => {
    render(<PublicPromptsPage />)
    const main = within(screen.getByRole('main'))
    expect(main.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
      PROMPT_CATEGORIES.map(({ slug }) => `/prompts/${slug}`)
    )
    expect(main.getByRole('heading', { name: 'All 300 prompts are in the app.' })).toBeTruthy()
  })
})

describe('/prompts/[category]', () => {
  it('shows the first ten prompts of each topic and none of the others', async () => {
    for (const category of PROMPT_CATEGORIES) {
      const { container, unmount } = render(await PublicPromptCategoryPage(params(category.slug)))
      expect(screen.getByRole('heading', { level: 1, name: category.publicTitle })).toBeTruthy()
      expect(container.querySelectorAll('ol > li')).toHaveLength(10)
      promptsIn(category.id).forEach((prompt, index) => {
        expect(container.textContent?.includes(prompt.text)).toBe(index < 10)
      })
      expect(screen.getByRole('heading', { name: '20 more on this topic are in the app.' })).toBeTruthy()
      unmount()
    }
  })

  it('exists for the topics only, with its own title and address', async () => {
    expect(dynamicParams).toBe(false)
    expect(generateStaticParams()).toHaveLength(10)
    await expect(PublicPromptCategoryPage(params('nope'))).rejects.toThrow('not found')
    expect(await generateMetadata(params('self-discovery'))).toMatchObject({
      title: '10 journaling prompts for self-discovery | LifeQuest',
      alternates: { canonical: 'https://uselifequest.com/prompts/self-discovery' },
    })
  })

  it('is in the sitemap', () => {
    const urls = sitemap().map(({ url }) => url)
    expect(urls).toContain('https://uselifequest.com/prompts')
    expect(urls).toContain('https://uselifequest.com/prompts/stress-and-anxiety')
  })
})
