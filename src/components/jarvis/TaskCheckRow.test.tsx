import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TaskList } from './TaskCheckRow'

const mocks = vi.hoisted(() => ({
  completeTaskWithReward: vi.fn(),
  toggleTask: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ client: true }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/tasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/tasks')>()),
  completeTaskWithReward: mocks.completeTaskWithReward,
  toggleTask: mocks.toggleTask,
}))

const TODAY = '2026-11-27'
const tasks = [
  { id: 't1', title: 'Bericht abgeben', due_date: '2026-11-25', priority: 'high' as const },
  { id: 't2', title: 'Sport', due_date: TODAY, priority: 'medium' as const },
]

beforeEach(() => {
  mocks.completeTaskWithReward.mockResolvedValue({ awarded: true, previousTotal: 100, newTotal: 105 })
  mocks.toggleTask.mockResolvedValue({})
})
afterEach(cleanup)

describe('TaskList check-off', () => {
  it('marks the task done at once and pays the reward', async () => {
    render(<TaskList tasks={tasks} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    await userEvent.click(screen.getByRole('button', { name: 'Bericht abgeben erledigen' }))

    expect(screen.getByRole('button', { name: 'Bericht abgeben erledigt' })).toBeTruthy()
    await waitFor(() =>
      expect(mocks.completeTaskWithReward).toHaveBeenCalledWith({ client: true }, 'user-1', { id: 't1', title: 'Bericht abgeben' }),
    )
    expect(mocks.toast).toHaveBeenCalledWith('Erledigt · +5 XP', expect.objectContaining({ duration: 5000 }))
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('reverts the row and shows an error when saving fails', async () => {
    mocks.completeTaskWithReward.mockRejectedValue(new Error('offline'))
    render(<TaskList tasks={tasks} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    await userEvent.click(screen.getByRole('button', { name: 'Sport erledigen' }))

    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('Aufgabe konnte nicht gespeichert werden.'))
    expect(screen.getByRole('button', { name: 'Sport erledigen' })).toBeTruthy()
  })

  it('reopens the task from the toast’s undo action', async () => {
    render(<TaskList tasks={tasks} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    await userEvent.click(screen.getByRole('button', { name: 'Sport erledigen' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled())

    const options = mocks.toast.mock.calls[0][1] as { action: { label: string; onClick: () => void } }
    expect(options.action.label).toBe('Rückgängig')
    options.action.onClick()

    await waitFor(() => expect(mocks.toggleTask).toHaveBeenCalledWith({ client: true }, 't2', false))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sport erledigen' })).toBeTruthy())
  })

  it('shows the empty text without tasks', () => {
    render(<TaskList tasks={[]} today={TODAY} userId="user-1" emptyText="Nichts offen" />)
    expect(screen.getByText('Nichts offen')).toBeTruthy()
  })
})
