// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { DayPlanBlock } from '@/lib/types'
import { buildEvent, hashEvent } from './events'
import { planCalendarSync } from './plan'
import type { CalendarSyncedRow, PlanForSync } from './types'

const APP = 'https://uselifequest.com'
const TODAY = '2026-12-11'

function block(id: string, start: string, end: string, title = id): DayPlanBlock {
  return { id, start_time: start, end_time: end, title, category: 'other' }
}

function rowFor(planDate: string, b: DayPlanBlock, overrides: Partial<CalendarSyncedRow> = {}): CalendarSyncedRow {
  return {
    planDate,
    blockId: b.id,
    calendarId: 'cal',
    eventId: `ev-${b.id}`,
    contentHash: hashEvent(buildEvent(b, planDate, 'UTC', APP)!),
    ...overrides,
  }
}

const run = (plans: PlanForSync[], rows: CalendarSyncedRow[], calendarId = 'cal') =>
  planCalendarSync({ plans, rows, calendarId, today: TODAY, timeZone: 'UTC', appUrl: APP })

describe('planCalendarSync', () => {
  it('creates an event for a block without one', () => {
    const ops = run([{ planDate: TODAY, blocks: [block('a', '09:00', '10:00')] }], [])
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({ kind: 'create', planDate: TODAY, blockId: 'a' })
  })

  it('leaves an unchanged block alone and updates a changed one', () => {
    const a = block('a', '09:00', '10:00')
    const b = block('b', '11:00', '12:00')
    const ops = run(
      [{ planDate: TODAY, blocks: [a, { ...b, title: 'Renamed' }] }],
      [rowFor(TODAY, a), rowFor(TODAY, b)]
    )
    expect(ops).toEqual([expect.objectContaining({ kind: 'update', blockId: 'b', eventId: 'ev-b' })])
  })

  it('deletes the event of a removed block, or of a whole removed plan, last', () => {
    const a = block('a', '09:00', '10:00')
    const gone = block('gone', '08:00', '08:30')
    const tomorrow = block('t', '09:00', '10:00')
    const ops = run(
      [{ planDate: TODAY, blocks: [a] }],
      [rowFor(TODAY, gone), rowFor('2026-12-12', tomorrow)]
    )
    expect(ops.map((op) => [op.kind, op.blockId])).toEqual([
      ['create', 'a'],
      ['delete', 'gone'],
      ['delete', 't'],
    ])
  })

  it('moves an event that is still in a previously chosen calendar', () => {
    const a = block('a', '09:00', '10:00')
    const ops = run([{ planDate: TODAY, blocks: [a] }], [rowFor(TODAY, a, { calendarId: 'old' })], 'new')
    expect(ops).toEqual([expect.objectContaining({ kind: 'move', fromCalendarId: 'old', eventId: 'ev-a' })])
  })

  it('ignores plans and rows dated before today', () => {
    const old = block('old', '09:00', '10:00')
    expect(run([{ planDate: '2026-12-10', blocks: [old] }], [rowFor('2026-12-09', old)])).toEqual([])
  })

  it('goes by date, then by start time', () => {
    const ops = run(
      [
        { planDate: '2026-12-12', blocks: [block('x', '08:00', '09:00')] },
        { planDate: TODAY, blocks: [block('late', '15:00', '16:00'), block('early', '07:00', '08:00')] },
      ],
      []
    )
    expect(ops.map((op) => op.blockId)).toEqual(['early', 'late', 'x'])
  })

  it('keeps the first of two blocks with the same id and skips invalid ones', () => {
    const ops = run(
      [{ planDate: TODAY, blocks: [block('dup', '09:00', '10:00'), block('dup', '11:00', '12:00'), block('bad', 'x', '10:00')] }],
      []
    )
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({ blockId: 'dup' })
    expect(ops[0].kind === 'create' && ops[0].event.start.dateTime).toBe(`${TODAY}T09:00:00`)
  })

  it('deletes the event of a block that became invalid', () => {
    const a = block('a', '09:00', '10:00')
    const ops = run([{ planDate: TODAY, blocks: [{ ...a, end_time: '' }] }], [rowFor(TODAY, a)])
    expect(ops).toEqual([expect.objectContaining({ kind: 'delete', blockId: 'a' })])
  })
})
