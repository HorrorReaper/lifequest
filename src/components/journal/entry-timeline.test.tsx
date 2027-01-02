import { cleanup, render, screen, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { EntryTimeline } from '@/components/journal/entry-timeline'
import type { JournalEntry, JournalResponse, TemplateField } from '@/lib/types'

function response(overrides: Partial<JournalResponse> = {}): JournalResponse {
  return {
    id: 'response-1',
    entry_id: 'entry-1',
    field_id: 'field-1',
    value_text: 'Shipped the planner flow',
    value_number: null,
    value_boolean: null,
    value_json: null,
    insight_type: null,
    topic_tags: [],
    insight_marked_at: null,
    insight_is_favorite: false,
    template_fields: { field_type: 'textarea', sort_order: 1 } as TemplateField,
    ...overrides,
  }
}

function entry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: 'entry-1',
    user_id: 'user-1',
    template_id: 'template-1',
    entry_date: '2026-12-25',
    is_complete: true,
    xp_earned: 25,
    created_at: '2026-12-25T20:00:00.000Z',
    updated_at: '2026-12-25T20:00:00.000Z',
    journal_templates: {
      id: 'template-1',
      user_id: null,
      name: 'Evening Review',
      description: null,
      entry_type: 'evening',
      icon: '🌙',
      is_default: true,
      is_system: true,
      xp_reward: 25,
      sort_order: 0,
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    journal_responses: [response()],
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

describe('EntryTimeline', () => {
  it('lists every entry as one row linking to it', () => {
    render(<EntryTimeline entries={[entry(), entry({ id: 'entry-2' })]} />)

    const rows = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(rows.map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual([
      '/journal/entry-1',
      '/journal/entry-2',
    ])
    expect(rows[0].textContent).toContain('Evening Review')
    expect(rows[0].textContent).toContain('Shipped the planner flow')
  })

  it('shows the day the entry is dated, also west of UTC', () => {
    render(<EntryTimeline entries={[entry()]} />)

    expect(screen.getByRole('link').textContent).toContain('Fri, Dec 25')
  })

  it('shows at most two insight labels', () => {
    render(
      <EntryTimeline
        entries={[
          entry({
            journal_responses: [
              response({ id: 'r1', insight_type: 'win' }),
              response({ id: 'r2', insight_type: 'learning' }),
              response({ id: 'r3', insight_type: 'idea' }),
            ],
          }),
        ]}
      />
    )

    expect(screen.getByText('Win')).toBeTruthy()
    expect(screen.getByText('Learning')).toBeTruthy()
    expect(screen.queryByText('Idea')).toBeNull()
  })

  it('has a line for an entry without a written answer', () => {
    render(<EntryTimeline entries={[entry({ journal_responses: [] })]} />)

    expect(screen.getByRole('link').textContent).toContain(
      'A quiet reflection saved for this day.'
    )
  })

  it('explains the empty list', () => {
    render(<EntryTimeline entries={[]} />)

    expect(screen.getByText('No reflections saved yet')).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
  })
})
