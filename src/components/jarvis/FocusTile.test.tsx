import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { FocusTile } from './FocusTile'

const mocks = vi.hoisted(() => ({
  finishFocusSession: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/focus-session-actions', () => ({
  startFocusSession: vi.fn(),
  startCommittedFocusSession: vi.fn(),
  finishFocusSession: mocks.finishFocusSession,
}))

const NOW = Date.parse('2026-11-27T10:00:00.000Z')
const session = (over: Partial<FocusSessionRow> = {}): FocusSessionRow => ({
  id: 's1', user_id: 'user-1', task_id: null, committed_task_ids: [], planned_minutes: 90, status: 'active',
  started_at: '2026-11-27T10:00:00.000Z', ended_at: null, actual_seconds: null,
  created_at: '2026-11-27T10:00:00.000Z', updated_at: '2026-11-27T10:00:00.000Z', ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
  mocks.finishFocusSession.mockResolvedValue({ awarded: true, xpAwarded: 90, previousTotal: 0, newTotal: 90 })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('FocusTile', () => {
  it('offers a 90-minute block when nothing is running', () => {
    render(<FocusTile initialSession={null} serverNow={NOW} />)
    expect(screen.getByText('90-Min-Fokus starten')).toBeTruthy()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/jarvis/focus')
  })

  it('shows the remaining time of a running block', async () => {
    render(<FocusTile initialSession={session({ planned_minutes: 25 })} serverNow={NOW} />)
    expect(screen.getByText('Fokus läuft')).toBeTruthy()
    expect(await screen.findByText('25:00')).toBeTruthy()
  })

  it('closes a block that ran out while Home was showing, once, with the XP toast', async () => {
    render(<FocusTile initialSession={session({ started_at: '2026-11-27T07:00:00.000Z' })} serverNow={NOW} />)
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'completed'))
    expect(mocks.finishFocusSession).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Fokus abgeschlossen · +90 XP'))
    expect(await screen.findByText('90-Min-Fokus starten')).toBeTruthy()
  })
})
