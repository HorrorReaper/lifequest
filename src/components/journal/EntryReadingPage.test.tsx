import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EntryReadingPage } from '@/components/journal/EntryReadingPage'
import type { ReadingItem } from '@/lib/journal-entry'

const items: ReadingItem[] = [
  {
    kind: 'answer',
    id: 'win',
    question: 'What was my biggest win today?',
    content: { kind: 'text', text: 'I finished the report.' },
    value: { field_id: 'win', insight_type: 'win', topic_tags: ['work'] },
  },
  { kind: 'heading', id: 'h', label: 'The day' },
  {
    kind: 'answer',
    id: 'rate',
    question: 'Rate your day',
    content: { kind: 'rating', value: 4, max: 5 },
    value: { field_id: 'rate' },
  },
]
const entry = {
  entryId: 'e1',
  entryDate: '2027-01-02',
  icon: '🌙',
  name: 'Evening Review',
  items,
  metrics: [],
  previous: null,
  next: null,
}

afterEach(cleanup)

describe('EntryReadingPage', () => {
  it('shows the entry as text, without a single input', () => {
    const { container } = render(<EntryReadingPage {...entry} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Evening Review' })).toBeTruthy()
    expect(screen.getByText('Saturday, January 2, 2027')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'What was my biggest win today?' })).toBeTruthy()
    expect(screen.getByText('I finished the report.')).toBeTruthy()
    expect(screen.getByText('Win')).toBeTruthy()
    expect(screen.getByText('#work')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'The day' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '4 of 5 stars' })).toBeTruthy()
    expect(container.querySelector('input, textarea, button')).toBeNull()
  })

  it('leads to the form, the journal and the entries around it', () => {
    render(
      <EntryReadingPage
        {...entry}
        previous={{ id: 'e0', entryDate: '2027-01-01', name: 'Free Write' }}
        next={{ id: 'e2', entryDate: '2027-01-03', name: 'Evening Review' }}
      />
    )
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href')
    expect(href('Edit')).toBe('/journal/e1/edit')
    expect(href('Journal')).toBe('/journal')
    expect(href('Previous entry: Free Write, Jan 1')).toBe('/journal/e0')
    expect(href('Next entry: Evening Review, Jan 3')).toBe('/journal/e2')
    expect(screen.getByText('Jan 1')).toBeTruthy()
  })

  it('names the neighbour instead of its date when both are from the same day', () => {
    render(<EntryReadingPage {...entry} previous={{ id: 'e0', entryDate: '2027-01-02', name: 'Morning Reflection' }} />)
    expect(screen.getByText('Morning Reflection')).toBeTruthy()
    expect(screen.queryByText('Jan 2')).toBeNull()
  })

  it('leads back to the archive it was opened from, also after paging on', () => {
    render(
      <EntryReadingPage {...entry} fromEntries previous={{ id: 'e0', entryDate: '2027-01-01', name: 'Free Write' }} />
    )
    expect(screen.getByRole('link', { name: 'Entries' }).getAttribute('href')).toBe('/journal/entries')
    expect(screen.getByRole('link', { name: /previous entry/i }).getAttribute('href')).toBe('/journal/e0?from=entries')
  })

  it('shows the metrics of the day, and says so when there is nothing to read', () => {
    const { rerender } = render(
      <EntryReadingPage {...entry} items={[]} metrics={[{ id: 'm', name: 'Weight', unit: 'kg', value: 81.6 }]} />
    )
    expect(screen.getByText('81.6 kg')).toBeTruthy()
    rerender(<EntryReadingPage {...entry} items={[]} />)
    expect(screen.getByText('Nothing was written in this entry.')).toBeTruthy()
  })
})
