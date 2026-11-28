import { describe, expect, it } from 'vitest'
import { focusHref, focusMinutesFor, formatMinutesLeft, minutesNowInTimezone, planNow, toPlanBlocks } from './plan'

const raw = [
  { id: 'b2', start_time: '10:30', end_time: '12:00', title: 'Mails', category: 'work' },
  { id: 'b1', start_time: '09:00', end_time: '10:30', title: 'Bericht', category: 'work', source_type: 'task', source_id: 't1' },
  { id: 'b3', start_time: '14:00', end_time: '15:00', title: 'Sport', category: 'health', source_type: 'habit', source_id: 'h1' },
]

describe('toPlanBlocks', () => {
  it('maps blocks and links only task sources', () => {
    const blocks = toPlanBlocks(raw)
    expect(blocks).toHaveLength(3)
    expect(blocks.find((b) => b.id === 'b1')).toEqual({
      id: 'b1', startTime: '09:00', endTime: '10:30', title: 'Bericht', taskId: 't1',
    })
    expect(blocks.find((b) => b.id === 'b3')?.taskId).toBeNull()
  })

  it('treats an end before the start as midnight and drops broken blocks', () => {
    const blocks = toPlanBlocks([
      { id: 'late', start_time: '23:00', end_time: '01:00', title: 'Nachtschicht' },
      { id: 'zero', start_time: '08:00', end_time: '08:00', title: 'Nichts' },
      { id: 'bad', start_time: '8 Uhr', end_time: '09:00', title: 'Kaputt' },
      'not a block',
    ])
    expect(blocks.map((b) => [b.id, b.endTime])).toEqual([['late', '24:00']])
  })

  it('returns an empty list for anything but an array', () => {
    expect(toPlanBlocks(null)).toEqual([])
    expect(toPlanBlocks({})).toEqual([])
  })
})

describe('planNow', () => {
  const blocks = toPlanBlocks(raw)

  it('finds the running block, its remaining time and the next block', () => {
    const now = planNow(blocks, 10 * 60) // 10:00
    expect(now.current?.id).toBe('b1')
    expect(now.next?.id).toBe('b2')
    expect(now.minutesLeft).toBe(30)
    expect(now.progress).toBeCloseTo(60 / 90)
    expect(now.finished).toBe(false)
  })

  it('reports the next block between blocks', () => {
    const now = planNow(blocks, 13 * 60) // 13:00
    expect(now.current).toBeNull()
    expect(now.next?.id).toBe('b3')
    expect(now.minutesLeft).toBeNull()
    expect(now.past.map((b) => b.id)).toEqual(['b1', 'b2'])
  })

  it('is finished after the last block', () => {
    const now = planNow(blocks, 16 * 60)
    expect(now.finished).toBe(true)
    expect(now.next).toBeNull()
  })

  it('is neither running nor finished without blocks', () => {
    expect(planNow([], 600)).toMatchObject({ current: null, next: null, finished: false, ordered: [] })
  })
})

describe('minutesNowInTimezone', () => {
  it('counts minutes since local midnight', () => {
    expect(minutesNowInTimezone(Date.parse('2026-11-28T09:15:00.000Z'), 'Europe/Berlin')).toBe(10 * 60 + 15)
    expect(minutesNowInTimezone(Date.parse('2026-11-28T23:30:00.000Z'), 'Europe/Berlin')).toBe(30)
  })
})

describe('focusMinutesFor', () => {
  const block = { id: 'b', startTime: '09:00', endTime: '10:30', title: 'Bericht', taskId: 't1' }

  it('uses the time left of a running block', () => {
    expect(focusMinutesFor(block, 9 * 60 + 20)).toBe(70)
  })

  it('uses the full length of a block that has not started', () => {
    expect(focusMinutesFor(block, 8 * 60)).toBe(90)
  })

  it('stays within 1–240 minutes', () => {
    expect(focusMinutesFor({ ...block, startTime: '06:00', endTime: '12:00' }, 5 * 60)).toBe(240)
    expect(focusMinutesFor(block, 10 * 60 + 29)).toBe(1)
  })
})

describe('focusHref', () => {
  it('pre-fills the focus screen with the duration and the linked task', () => {
    const block = { id: 'b', startTime: '09:00', endTime: '10:30', title: 'Bericht', taskId: 't 1' }
    expect(focusHref(block, 9 * 60 + 20)).toBe('/jarvis/focus?dauer=70&aufgabe=t%201')
    expect(focusHref({ ...block, taskId: null }, 8 * 60)).toBe('/jarvis/focus?dauer=90')
  })
})

describe('formatMinutesLeft', () => {
  it('uses minutes below an hour and hours plus minutes above', () => {
    expect(formatMinutesLeft(35)).toBe('noch 35 Min')
    expect(formatMinutesLeft(80)).toBe('noch 1 Std 20 Min')
    expect(formatMinutesLeft(120)).toBe('noch 2 Std')
  })
})
