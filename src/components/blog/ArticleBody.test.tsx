import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ArticleBody } from '@/components/blog/ArticleBody'

vi.mock('@/lib/blog', () => ({
  articleImage: (slug: string, file: string) => ({ src: `/blog/${slug}/${file}`, width: 1600, height: 900 }),
}))

afterEach(cleanup)

const show = (body: string) => render(<ArticleBody slug="evening-review" body={body} />)

describe('ArticleBody', () => {
  it('keeps headings below the page title', () => {
    show('# One\n\n## Two\n\n### Three')

    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2)
    expect(screen.getByRole('heading', { level: 3, name: 'Three' })).toBeTruthy()
  })

  it('opens only external links in a new tab, and vouches for them', () => {
    show('[inside](/login) and [outside](https://example.com)')

    const inside = screen.getByRole('link', { name: 'inside' })
    expect(inside.getAttribute('href')).toBe('/login')
    expect(inside.getAttribute('target')).toBeNull()

    const outside = screen.getByRole('link', { name: 'outside' })
    expect(outside.getAttribute('target')).toBe('_blank')
    expect(outside.getAttribute('rel')).toBe('noopener')
  })

  it('shows an image with its size, description and caption, outside a paragraph', () => {
    const { container } = show('![A tent](tent.jpg "Camp on day one")')

    const image = screen.getByRole('img', { name: 'A tent' })
    expect(image.getAttribute('width')).toBe('1600')
    expect(image.getAttribute('height')).toBe('900')
    expect(container.querySelector('figure figcaption')?.textContent).toBe('Camp on day one')
    expect(container.querySelector('p figure')).toBeNull()
  })

  it('leaves the caption out without one', () => {
    const { container } = show('![A tent](tent.jpg)')

    expect(container.querySelector('figcaption')).toBeNull()
  })

  it('drops raw HTML', () => {
    const { container } = show('Hi <script>alert(1)</script>there')

    expect(container.querySelector('script')).toBeNull()
  })
})
