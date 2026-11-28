import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JarvisPlanBlock } from '@/lib/jarvis/plan'
import { PlanNowPanel } from './PlanNowPanel'

const blocks: JarvisPlanBlock[] = [
  { id: 'b1', startTime: '09:00', endTime: '10:30', title: 'Bericht schreiben', taskId: null },
  { id: 'b2', startTime: '10:30', endTime: '11:00', title: 'Mails beantworten', taskId: null },
]
// 10:00 in UTC
const AT_10 = Date.parse('2026-11-28T10:00:00.000Z')

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderAt(ms: number, plan = blocks) {
  vi.setSystemTime(ms)
  return render(<PlanNowPanel blocks={plan} timezone="UTC" serverNow={ms} />)
}

describe('PlanNowPanel', () => {
  it('shows the running block, the time left and what comes next', () => {
    renderAt(AT_10)
    expect(screen.getByText('09:00–10:30')).toBeTruthy()
    expect(screen.getByText('Bericht schreiben')).toBeTruthy()
    expect(screen.getByText('noch 30 Min')).toBeTruthy()
    expect(screen.getByText('Danach: 10:30 Mails beantworten')).toBeTruthy()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/jarvis/tag')
  })

  it('announces the next block between blocks', () => {
    renderAt(Date.parse('2026-11-28T08:00:00.000Z'))
    expect(screen.getByText('Als Nächstes um 09:00')).toBeTruthy()
    expect(screen.getByText('Bericht schreiben')).toBeTruthy()
  })

  it('reports a finished plan', () => {
    renderAt(Date.parse('2026-11-28T12:00:00.000Z'))
    expect(screen.getByText('Tagesplan erledigt')).toBeTruthy()
  })

  it('explains where to plan when there is no plan', () => {
    renderAt(AT_10, [])
    expect(screen.getByText('Kein Tagesplan für heute')).toBeTruthy()
    expect(screen.getByText('Lege ihn in LifeQuest unter „Plan“ an.')).toBeTruthy()
  })

  it('moves on with the clock', () => {
    renderAt(Date.parse('2026-11-28T10:29:30.000Z'))
    expect(screen.getByText('Bericht schreiben')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    // The tick lands on 10:30:00: "Bericht" has ended, "Mails" (10:30–11:00) is running.
    expect(screen.getByText('Mails beantworten')).toBeTruthy()
    expect(screen.getByText('noch 30 Min')).toBeTruthy()
  })
})
