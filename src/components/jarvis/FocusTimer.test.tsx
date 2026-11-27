import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FocusSessionRow } from '@/lib/supabase/database.types'
import { FocusTimer } from './FocusTimer'

const mocks = vi.hoisted(() => ({
  startFocusSession: vi.fn(),
  startCommittedFocusSession: vi.fn(),
  finishFocusSession: vi.fn(),
  maybeSingle: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: mocks.maybeSingle }
    return { from: () => chain }
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/focus-session-actions', () => ({
  startFocusSession: mocks.startFocusSession,
  startCommittedFocusSession: mocks.startCommittedFocusSession,
  finishFocusSession: mocks.finishFocusSession,
}))

const NOW = Date.parse('2026-11-27T10:00:00.000Z')
const session = (over: Partial<FocusSessionRow> = {}): FocusSessionRow => ({
  id: 's1', user_id: 'user-1', task_id: null, committed_task_ids: [], planned_minutes: 90, status: 'active',
  started_at: '2026-11-27T10:00:00.000Z', ended_at: null, actual_seconds: null,
  created_at: '2026-11-27T10:00:00.000Z', updated_at: '2026-11-27T10:00:00.000Z', ...over,
})
const tasks = [{ id: 't1', title: 'Bericht', due_date: null, priority: 'medium' as const }]

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
  mocks.startFocusSession.mockResolvedValue(session())
  mocks.finishFocusSession.mockResolvedValue({ awarded: true, xpAwarded: 90, previousTotal: 0, newTotal: 90 })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

// userEvent must advance the fake clock, otherwise its internal delays never resolve.
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

describe('FocusTimer', () => {
  it('defaults to 90 minutes and steps by 5 within 1–240', async () => {
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    expect(screen.getByText('90 Min')).toBeTruthy()
    await user().click(screen.getByRole('button', { name: '5 Minuten mehr' }))
    expect(screen.getByText('95 Min')).toBeTruthy()
    await user().click(screen.getByRole('button', { name: '25' }))
    expect(screen.getByText('25 Min')).toBeTruthy()
  })

  it('starts a plain session with the chosen duration', async () => {
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    await user().click(screen.getByRole('button', { name: 'Fokus starten' }))
    await waitFor(() => expect(mocks.startFocusSession).toHaveBeenCalledWith(expect.anything(), 90, undefined))
    expect(await screen.findByText('1:30:00')).toBeTruthy()
  })

  it('starts a committed session with the linked tasks and reads the new session back', async () => {
    mocks.startCommittedFocusSession.mockResolvedValue(undefined)
    mocks.maybeSingle.mockResolvedValue({ data: session({ committed_task_ids: ['t1'] }), error: null })
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    const u = user()
    await u.click(screen.getByRole('button', { name: 'Aufgaben verknüpfen' }))
    await u.click(await screen.findByRole('button', { name: 'Bericht' }))
    await u.click(screen.getByRole('button', { name: 'Fertig' }))
    await u.click(screen.getByRole('button', { name: 'Fokus starten' }))
    await waitFor(() =>
      expect(mocks.startCommittedFocusSession).toHaveBeenCalledWith(expect.anything(), 90, ['t1']),
    )
    expect(mocks.startFocusSession).not.toHaveBeenCalled()
    expect(await screen.findByText('1:30:00')).toBeTruthy()
  })

  it('drops a linked task that is no longer open instead of keeping or sending it', async () => {
    const { rerender } = render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    const u = user()
    await u.click(screen.getByRole('button', { name: 'Aufgaben verknüpfen' }))
    await u.click(await screen.findByRole('button', { name: 'Bericht' }))
    await u.click(screen.getByRole('button', { name: 'Fertig' }))
    expect(screen.getByRole('button', { name: '1 Aufgabe verknüpft' })).toBeTruthy()

    rerender(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={[]} />)
    expect(screen.getByRole('button', { name: 'Aufgaben verknüpfen' })).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Fokus starten' }))
    await waitFor(() => expect(mocks.startFocusSession).toHaveBeenCalledWith(expect.anything(), 90, undefined))
    expect(mocks.startCommittedFocusSession).not.toHaveBeenCalled()
  })

  it('shows the cancel dialog without a backdrop blur', async () => {
    render(<FocusTimer userId="user-1" initialSession={session()} serverNow={NOW} openTasks={tasks} />)
    await user().click(screen.getByRole('button', { name: 'Abbrechen' }))
    const overlay = await waitFor(() => {
      const el = document.querySelector('[data-slot="dialog-overlay"]')
      if (!el) throw new Error('no overlay')
      return el
    })
    expect(overlay.className).toContain('backdrop-blur-none')
    expect(overlay.className).not.toContain('backdrop-blur-xs')
  })

  it('counts down and auto-finishes correctly when the block is started after minutes on the idle screen', async () => {
    mocks.startFocusSession.mockImplementation(async () =>
      session({ planned_minutes: 1, started_at: new Date(Date.now()).toISOString() }),
    )
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    await act(async () => {
      vi.advanceTimersByTime(10 * 60_000)
    })
    await user().click(screen.getByRole('button', { name: 'Fokus starten' }))
    expect(await screen.findByText(/^0?1:00$|^00:(59|60)$/)).toBeTruthy()

    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByText(/^00:(29|30|31)$/)).toBeTruthy()
    expect(mocks.finishFocusSession).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(31_000)
    })
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'completed'))
    expect(mocks.finishFocusSession).toHaveBeenCalledTimes(1)
  })

  it('reports a failed start instead of swallowing it', async () => {
    mocks.startFocusSession.mockRejectedValue(new Error('boom'))
    render(<FocusTimer userId="user-1" initialSession={null} serverNow={NOW} openTasks={tasks} />)
    await user().click(screen.getByRole('button', { name: 'Fokus starten' }))
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('Fokus konnte nicht gestartet werden.'))
    expect(screen.getByRole('button', { name: 'Fokus starten' })).toBeTruthy()
  })

  it('finishes automatically at zero and shows the XP', async () => {
    render(
      <FocusTimer userId="user-1" initialSession={session({ planned_minutes: 1 })} serverNow={NOW} openTasks={tasks} />,
    )
    await act(async () => {
      vi.advanceTimersByTime(61_000)
    })
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'completed'))
    expect(mocks.finishFocusSession).toHaveBeenCalledTimes(1)
    expect(mocks.toast).toHaveBeenCalledWith('Fokus abgeschlossen · +90 XP')
  })

  it('closes an already expired session on load', async () => {
    render(
      <FocusTimer
        userId="user-1"
        initialSession={session({ started_at: '2026-11-27T07:00:00.000Z' })}
        serverNow={NOW}
        openTasks={tasks}
      />,
    )
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'completed'))
  })

  it('does not retry the automatic close in a loop when it fails', async () => {
    mocks.finishFocusSession.mockRejectedValue(new Error('offline'))
    render(
      <FocusTimer
        userId="user-1"
        initialSession={session({ started_at: '2026-11-27T07:00:00.000Z' })}
        serverNow={NOW}
        openTasks={tasks}
      />,
    )
    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith('Die Fokus-Sitzung konnte nicht beendet werden.'),
    )
    await act(async () => {
      vi.advanceTimersByTime(5_000)
    })
    expect(mocks.finishFocusSession).toHaveBeenCalledTimes(1)
  })

  it('cancels only after confirmation', async () => {
    render(<FocusTimer userId="user-1" initialSession={session()} serverNow={NOW} openTasks={tasks} />)
    const u = user()
    await u.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(mocks.finishFocusSession).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Ja, abbrechen' }))
    await waitFor(() => expect(mocks.finishFocusSession).toHaveBeenCalledWith(expect.anything(), 's1', 'cancelled'))
  })
})
