import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { EntryArchive, type JournalArchiveEntry } from '@/components/journal/entry-archive'

const template = { id: 'tpl-evening', name: 'Evening Review', icon: '🌙' }

function entry(id: string, text: string | null, overrides: Partial<JournalArchiveEntry> = {}): JournalArchiveEntry {
  return {
    id,
    entry_date: '2027-01-02',
    xp_earned: 25,
    journal_templates: template,
    journal_responses: [
      {
        value_text: text,
        value_number: null,
        value_boolean: null,
        value_json: null,
        insight_type: null,
        topic_tags: [],
        template_fields: { label: 'Biggest win', field_type: 'textarea', sort_order: 1 },
      },
    ],
    ...overrides,
  }
}

const originalTimezone = process.env.TZ

beforeAll(() => {
  // West of UTC, where reading a date-only string as a Date lands on the day before.
  process.env.TZ = 'America/Los_Angeles'
})

afterAll(() => {
  if (originalTimezone === undefined) delete process.env.TZ
  else process.env.TZ = originalTimezone
})

afterEach(cleanup)

describe('EntryArchive', () => {
  it('shows what was written, so entries of one template can be told apart', () => {
    render(
      <EntryArchive
        entries={[entry('e1', 'Finished the report'), entry('e2', 'Called my sister')]}
        templates={[template]}
      />
    )

    const rows = screen.getAllByRole('link')
    expect(rows[0].textContent).toContain('Evening Review')
    expect(rows[0].textContent).toContain('Finished the report')
    expect(rows[1].textContent).toContain('Called my sister')
    expect(rows[0].getAttribute('href')).toBe('/journal/e1?from=entries')
  })

  it('leaves the line out of an entry without a written answer', () => {
    const { container } = render(<EntryArchive entries={[entry('e1', null)]} templates={[template]} />)

    expect(container.querySelector('[data-slot="entry-excerpt"]')).toBeNull()
  })

  it('shows the day the entry is dated, also west of UTC', () => {
    render(<EntryArchive entries={[entry('e1', 'Text')]} templates={[template]} />)

    expect(screen.getByRole('link').textContent).toContain('Sat, Jan 2, 2027')
  })

  it('still finds an entry by its text', () => {
    render(
      <EntryArchive
        entries={[entry('e1', 'Finished the report'), entry('e2', 'Called my sister')]}
        templates={[template]}
      />
    )
    fireEvent.change(screen.getByPlaceholderText(/Search entries/), { target: { value: 'sister' } })

    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link').textContent).toContain('Called my sister')
  })
})
