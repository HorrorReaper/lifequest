// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { DayPlanBlock } from '@/lib/types'
import { blockKind, buildEvent, hashEvent } from './events'

function block(overrides: Partial<DayPlanBlock> = {}): DayPlanBlock {
  return { id: 'b1', start_time: '09:00', end_time: '10:30', title: 'Write brief', category: 'deep_work', ...overrides }
}

const APP = 'https://uselifequest.com'

describe('buildEvent', () => {
  it('places the block on its date in the profile timezone', () => {
    expect(buildEvent(block({ outcome_role: 'must_win', source_type: 'task' }), '2026-12-11', 'Europe/Berlin', APP)).toEqual({
      summary: 'Write brief',
      description: 'Main focus\n\nPlanned in LifeQuest: https://uselifequest.com/plan',
      start: { dateTime: '2026-12-11T09:00:00', timeZone: 'Europe/Berlin' },
      end: { dateTime: '2026-12-11T10:30:00', timeZone: 'Europe/Berlin' },
      reminders: { useDefault: true },
      extendedProperties: { private: { lifequestBlockId: 'b1', lifequestPlanDate: '2026-12-11' } },
      status: 'confirmed',
    })
  })

  it('ends on the next day at 24:00 or when the end is not after the start', () => {
    expect(buildEvent(block({ start_time: '23:00', end_time: '24:00' }), '2026-12-31', 'UTC', APP)?.end).toEqual({
      dateTime: '2027-01-01T00:00:00',
      timeZone: 'UTC',
    })
    expect(buildEvent(block({ start_time: '23:30', end_time: '00:30' }), '2026-12-11', 'UTC', APP)?.end.dateTime).toBe(
      '2026-12-12T00:30:00'
    )
  })

  it('skips a block whose times are not valid', () => {
    expect(buildEvent(block({ start_time: '9:00' }), '2026-12-11', 'UTC', APP)).toBeNull()
    expect(buildEvent(block({ end_time: '25:00' }), '2026-12-11', 'UTC', APP)).toBeNull()
    expect(buildEvent(block({ start_time: '24:00' }), '2026-12-11', 'UTC', APP)).toBeNull()
  })

  it('names an empty title', () => {
    expect(buildEvent(block({ title: '   ' }), '2026-12-11', 'UTC', APP)?.summary).toBe('Untitled block')
  })

  it('falls back to "Untitled block" when the stored title is not a string', () => {
    for (const title of [42, { text: 'x' }, ['a'], null, true]) {
      const event = buildEvent(block({ title: title as unknown as string }), '2026-12-11', 'UTC', APP)
      expect(event?.summary).toBe('Untitled block')
    }
  })
})

describe('blockKind', () => {
  it('prefers the priority, then the source, then a plain block', () => {
    expect(blockKind(block({ outcome_role: 'progress', source_type: 'task' }))).toBe('Second task')
    expect(blockKind(block({ outcome_role: 'health' }))).toBe('Recharge')
    expect(blockKind(block({ source_type: 'habit' }))).toBe('Habit')
    expect(blockKind(block({ source_type: 'journal' }))).toBe('Reflection')
    expect(blockKind(block({ source_type: 'workout' }))).toBe('Training')
    expect(blockKind(block({ source_type: 'task' }))).toBe('Task')
    expect(blockKind(block({ source_type: 'manual' }))).toBe('Plan block')
    expect(blockKind(block())).toBe('Plan block')
  })

  it('ignores inherited object keys such as "toString" and "__proto__"', () => {
    for (const key of ['toString', '__proto__', 'constructor', 'hasOwnProperty']) {
      expect(blockKind(block({ outcome_role: key as never }))).toBe('Plan block')
      expect(blockKind(block({ source_type: key as never }))).toBe('Plan block')
      expect(buildEvent(block({ source_type: key as never }), '2026-12-11', 'UTC', APP)?.description).toBe(
        'Plan block\n\nPlanned in LifeQuest: https://uselifequest.com/plan'
      )
    }
  })
})

describe('hashEvent', () => {
  it('changes with the title, the times or the timezone, and only then', () => {
    const base = buildEvent(block(), '2026-12-11', 'UTC', APP)!
    expect(hashEvent(base)).toBe(hashEvent(buildEvent(block(), '2026-12-11', 'UTC', APP)!))
    expect(hashEvent(base)).not.toBe(hashEvent(buildEvent(block({ title: 'Other' }), '2026-12-11', 'UTC', APP)!))
    expect(hashEvent(base)).not.toBe(hashEvent(buildEvent(block({ end_time: '11:00' }), '2026-12-11', 'UTC', APP)!))
    expect(hashEvent(base)).not.toBe(hashEvent(buildEvent(block(), '2026-12-11', 'Europe/Berlin', APP)!))
  })
})
