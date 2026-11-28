import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JarvisPlanBlock } from '@/lib/jarvis/plan'
import { PlanTimeline } from './PlanTimeline'

const scrollIntoView = vi.fn()
const blocks: JarvisPlanBlock[] = [
  { id: 'b1', startTime: '08:00', endTime: '09:00', title: 'Bericht', taskId: 't1', taskCompleted: true },
  { id: 'b2', startTime: '09:00', endTime: '09:30', title: 'Anruf', taskId: 't2', taskCompleted: false },
  { id: 'b3', startTime: '10:00', endTime: '11:00', title: 'Lesen', taskId: null },
  { id: 'b4', startTime: '14:00', endTime: '15:00', title: 'Sport', taskId: null },
]
const AT_1030 = Date.parse('2026-11-28T10:30:00.000Z')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(AT_1030)
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  scrollIntoView.mockReset()
})

describe('PlanTimeline', () => {
  it('shows past, current and upcoming blocks', () => {
    render(<PlanTimeline blocks={blocks} timezone="UTC" serverNow={AT_1030} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText('erledigt')).toBeTruthy()
    expect(within(rows[1]).getByText('offen')).toBeTruthy()
    expect(rows[2].getAttribute('aria-current')).toBe('time')
    expect(within(rows[2]).getByText('noch 30 Min')).toBeTruthy()
    expect(rows[3].getAttribute('aria-current')).toBeNull()
  })

  it('scrolls the current block into view', () => {
    render(<PlanTimeline blocks={blocks} timezone="UTC" serverNow={AT_1030} />)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  })

  it('offers a pre-filled focus start on the current and the next block only', () => {
    render(<PlanTimeline blocks={blocks} timezone="UTC" serverNow={AT_1030} />)
    const links = screen.getAllByRole('link', { name: 'Fokus starten' })
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/jarvis/focus?dauer=30', '/jarvis/focus?dauer=60'])
    const rows = screen.getAllByRole('listitem')
    expect(within(rows[2]).getByRole('link', { name: 'Fokus starten' })).toBeTruthy()
    expect(within(rows[3]).getByRole('link', { name: 'Fokus starten' })).toBeTruthy()
    expect(within(rows[0]).queryByRole('link')).toBeNull()
  })

  it('shows the empty state without blocks', () => {
    render(<PlanTimeline blocks={[]} timezone="UTC" serverNow={AT_1030} />)
    expect(screen.getByText('Kein Tagesplan für heute')).toBeTruthy()
  })
})
