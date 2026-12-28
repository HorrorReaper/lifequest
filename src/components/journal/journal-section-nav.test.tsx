import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { JournalSectionNav } from '@/components/journal/journal-section-nav'

afterEach(cleanup)

describe('JournalSectionNav', () => {
  it('names every sub-page and links to it', () => {
    render(<JournalSectionNav />)

    const nav = screen.getByRole('navigation', { name: 'Journal sections' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Diary', '/journal/diary'],
      ['Prompts', '/journal/prompts'],
      ['Insights', '/journal/insights'],
      ['Metrics', '/journal/metrics'],
      ['Templates', '/journal/templates'],
    ])
  })
})
