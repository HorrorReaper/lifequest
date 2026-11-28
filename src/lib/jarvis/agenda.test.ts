import { describe, expect, it } from 'vitest'
import type { ContactOccurrence } from '@/lib/contacts/types'
import { buildAgenda, shortDayLabel } from './agenda'

const occ = (over: Partial<ContactOccurrence>): ContactOccurrence =>
  ({ id: 'o1', title: 'Anna', kind: 'birthday', occurrence_date: '2026-11-29', ...over }) as ContactOccurrence

describe('shortDayLabel', () => {
  it('formats German short weekday and date', () => {
    expect(shortDayLabel('2026-11-28')).toBe('Sa, 28.11.')
    expect(shortDayLabel('2026-11-30')).toBe('Mo, 30.11.')
  })
})

describe('buildAgenda', () => {
  const days = buildAgenda({
    today: '2026-11-28',
    plans: [
      {
        plan_date: '2026-11-28',
        blocks: [
          { id: 'a', start_time: '08:00', end_time: '09:00', title: 'A', category: 'work' },
          { id: 'b', start_time: '16:00', end_time: '18:00', title: 'B', category: 'work' },
        ] as never,
      },
    ],
    tasks: [
      { id: 't2', title: 'zahnarzt', due_date: '2026-11-28', is_completed: false, project_id: null },
      { id: 't1', title: 'Ärzte anrufen', due_date: '2026-11-28', is_completed: false, project_id: null },
      { id: 't3', title: 'Altes', due_date: '2026-11-28', is_completed: true, project_id: null },
      { id: 't4', title: 'Später', due_date: '2026-12-10', is_completed: false, project_id: null },
    ],
    occasions: [
      occ({}),
      occ({ id: 'o2', title: 'Hochzeitstag', kind: 'anniversary' }),
      occ({ id: 'o3', title: 'Team', kind: 'custom', occurrence_date: '2026-11-30' }),
    ],
  })

  it('always covers seven days with German labels', () => {
    expect(days.map((d) => d.date)).toEqual([
      '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04',
    ])
    expect(days[0]).toMatchObject({ label: 'Heute', secondary: 'Sa, 28.11.' })
    expect(days[1]).toMatchObject({ label: 'Morgen', secondary: 'So, 29.11.' })
    expect(days[2]).toMatchObject({ label: 'Mo, 30.11.', secondary: null })
  })

  it('orders plan, occasions, then open tasks before done ones', () => {
    expect(days[0].entries.map((e) => e.label)).toEqual([
      'Tagesplan · 2 Blöcke · 08:00–18:00',
      'Ärzte anrufen',
      'zahnarzt',
      'Altes',
    ])
    expect(days[0].entries[3]).toMatchObject({ kind: 'task', done: true })
  })

  it('labels occasions by kind and sorts them by title', () => {
    expect(days[1].entries.map((e) => e.label)).toEqual(['Geburtstag · Anna', 'Jahrestag · Hochzeitstag'])
    expect(days[2].entries.map((e) => e.label)).toEqual(['Termin · Team'])
  })

  it('leaves empty days empty and ignores entries outside the window', () => {
    expect(days[5].entries).toEqual([])
    expect(days.flatMap((d) => d.entries).some((e) => e.label === 'Später')).toBe(false)
  })

  it('uses the singular for one block', () => {
    const [day] = buildAgenda({
      today: '2026-11-28',
      plans: [
        { plan_date: '2026-11-28', blocks: [{ id: 'a', start_time: '08:00', end_time: '09:00', title: 'A', category: 'work' }] as never },
      ],
      tasks: [],
      occasions: [],
    })
    expect(day.entries[0].label).toBe('Tagesplan · 1 Block · 08:00–09:00')
  })
})
