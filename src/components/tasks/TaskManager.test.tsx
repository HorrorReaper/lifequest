import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ManagedTask } from '@/lib/tasks'
import { installLocalStorageStub } from '../../../test/local-storage-stub'
import { TaskList } from './TaskList'

const mocks = vi.hoisted(() => ({
  fetchTasks: vi.fn(),
  toggleTask: vi.fn(),
  updateTask: vi.fn(),
  awardTaskCompletionXp: vi.fn(),
  toast: vi.fn(),
  playTickSound: vi.fn(),
  playFinishSound: vi.fn(),
}))

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ client: true }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/check-sound', () => ({
  playTickSound: mocks.playTickSound,
  playFinishSound: mocks.playFinishSound,
}))
vi.mock('@/lib/tasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/tasks')>()),
  fetchTasks: mocks.fetchTasks,
  toggleTask: mocks.toggleTask,
  updateTask: mocks.updateTask,
  awardTaskCompletionXp: mocks.awardTaskCompletionXp,
}))
vi.mock('@/lib/task-bets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/task-bets')>()),
  fetchTaskBets: vi.fn(async () => new Map()),
  settleTaskBets: vi.fn(async () => []),
}))

const TODAY = '2026-11-19'
const task = (over: Partial<ManagedTask>): ManagedTask => ({
  id: 'bank',
  user_id: 'user-1',
  title: 'Call the bank',
  description: null,
  is_completed: false,
  due_date: TODAY,
  priority: 'medium',
  created_at: '2026-11-18T08:00:00Z',
  updated_at: '2026-11-18T08:00:00Z',
  ...over,
})

/** The server as the tests see it: what was saved is what a reload returns. */
let stored: ManagedTask[]

function serve(tasks: ManagedTask[]) {
  stored = tasks
}

beforeEach(() => {
  installLocalStorageStub()
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-11-19T10:00:00Z') })
  const save = (id: string, patch: Partial<ManagedTask>) => {
    stored = stored.map((item) =>
      item.id === id ? { ...item, ...patch, updated_at: new Date().toISOString() } : item
    )
    return stored.find((item) => item.id === id)
  }
  mocks.fetchTasks.mockImplementation(async () => stored)
  mocks.toggleTask.mockImplementation(async (_client, id: string, done: boolean) => save(id, { is_completed: done }))
  mocks.updateTask.mockImplementation(async (_client, id: string, patch: Partial<ManagedTask>) => save(id, patch))
  mocks.awardTaskCompletionXp.mockResolvedValue({ awarded: true, previousTotal: 0, newTotal: 5 })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const show = () => render(<TaskList userId="user-1" today={TODAY} timezone="UTC" title="Tasks" />)
const check = (title: string) => screen.getByRole('checkbox', { name: `Complete ${title}` })
const scene = () => screen.queryByTestId('summit-scene')

describe('TaskManager page', () => {
  it('shows every open task with its priority and the count for today', async () => {
    serve([
      task({ id: 'a', title: 'Low one', priority: 'low' }),
      task({ id: 'b', title: 'High one', priority: 'high' }),
      task({ id: 'c', title: 'Old one', due_date: '2026-11-17' }),
      task({ id: 'd', title: 'Someday', due_date: null }),
    ])
    show()

    expect(await screen.findByText('3 left for today')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Today\s*3/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /No date\s*1/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Done' })).toBeTruthy()
    const earlier = within(screen.getByRole('region', { name: 'From earlier' }))
    expect(earlier.getByText('Medium')).toBeTruthy()
    expect(earlier.getByText(/From Nov 17/)).toBeTruthy()
    const today = screen.getByRole('region', { name: 'Today' })
    expect(today.textContent).toMatch(/High one.*High.*Low one.*Low/)
  })

  it('finds a task in any view and narrows by priority', async () => {
    serve([
      task({ id: 'a', title: 'Dentist', due_date: '2026-12-01' }),
      task({ id: 'b', title: 'Dentist bill', due_date: null, priority: 'high' }),
      task({ id: 'c', title: 'Groceries' }),
    ])
    const actor = user()
    show()
    await screen.findByText('Groceries')
    expect(screen.queryByRole('textbox', { name: 'Search all tasks' })).toBeNull()

    await actor.click(screen.getByRole('button', { name: 'Search tasks' }))
    await actor.type(screen.getByRole('textbox', { name: 'Search all tasks' }), 'dentist')
    expect(screen.getByText('2 found in all tasks')).toBeTruthy()
    expect(screen.queryByText('Groceries')).toBeNull()

    await actor.click(screen.getByRole('button', { name: 'High' }))
    expect(screen.getByText('1 found in all tasks')).toBeTruthy()

    await actor.click(screen.getByRole('button', { name: 'Close search' }))
    expect(screen.getByText('Groceries')).toBeTruthy()
  })

  it('offers undated tasks on a day with nothing due, and puts one on today', async () => {
    serve([
      task({ id: 'a', title: 'Desk chair', due_date: null }),
      task({ id: 'b', title: 'Two', due_date: null }),
      task({ id: 'c', title: 'Three', due_date: null }),
      task({ id: 'd', title: 'Four', due_date: null }),
    ])
    const actor = user()
    show()
    expect(await screen.findByText('Nothing due today.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Do .* today$/ })).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'All 4 without a date' })).toBeTruthy()

    await actor.click(screen.getAllByRole('button', { name: /^Do .* today$/ })[0])
    await screen.findByText('1 left for today')
    expect(mocks.updateTask.mock.calls[0][2]).toEqual({ due_date: TODAY })

    // Undo puts it back where it was.
    const [message, options] = mocks.toast.mock.calls.at(-1)!
    expect(message).toBe('Added to today')
    await act(async () => options.action.onClick())
    expect(mocks.updateTask.mock.calls.at(-1)![2]).toEqual({ due_date: null })
    expect(await screen.findByText('Nothing due today.')).toBeTruthy()
  })
})

describe('ticking a task off', () => {
  it('plays its sound and leaves, and moves to "Done today" only then', async () => {
    serve([task({}), task({ id: 'b', title: 'Other' })])
    show()
    await screen.findByText('Call the bank')
    fireEvent.click(check('Call the bank'))

    expect(mocks.playTickSound).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('check-burst')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Reopen Call the bank' })).toBeTruthy()
    await advance(500)
    expect(screen.queryByRole('region', { name: 'Done today' })).toBeNull()

    await advance(600)
    expect(within(screen.getByRole('region', { name: 'Done today' })).getByText('Call the bank')).toBeTruthy()
    expect(screen.queryByTestId('check-burst')).toBeNull()
    expect(screen.getByText('1 left for today')).toBeTruthy()
    expect(scene()).toBeNull()
    expect(mocks.toast.mock.calls.at(-1)![0]).toBe('+5 XP')
  })

  it('keeps the list on screen while the saved change is read back', async () => {
    serve([task({}), task({ id: 'b', title: 'Other' })])
    show()
    await screen.findByText('Call the bank')
    mocks.fetchTasks.mockImplementation(() => new Promise(() => undefined))
    fireEvent.click(check('Call the bank'))
    await advance(1200)
    expect(screen.queryByLabelText('Loading tasks')).toBeNull()
    expect(screen.getByText('Other')).toBeTruthy()
  })
})

describe('finishing the day', () => {
  it('sends the hiker up once the last task for today is done', async () => {
    serve([
      task({}),
      task({ id: 'done', title: 'Water the plants', is_completed: true, updated_at: '2026-11-19T07:00:00Z' }),
      task({ id: 'later', title: 'Later', due_date: null }),
    ])
    show()
    await screen.findByText('Call the bank')
    fireEvent.click(check('Call the bank'))
    await advance(1000)

    expect(screen.getByText('That was everything for today.')).toBeTruthy()
    expect(screen.getByText('2 tasks finished. Enjoy the rest of it.')).toBeTruthy()
    expect(scene()!.dataset.playing).toBe('true')
    expect(screen.getByText('All tasks for today are done')).toBeTruthy()
    // No new work right after the last one.
    expect(screen.queryByText('Waiting without a date')).toBeNull()

    expect(mocks.playFinishSound).not.toHaveBeenCalled()
    await advance(1700)
    expect(mocks.playFinishSound).toHaveBeenCalledTimes(1)
    await advance(2500)
    expect(scene()!.dataset.playing).toBeUndefined()
  })

  it('shows the still picture on a day that was already finished', async () => {
    serve([task({ is_completed: true, updated_at: '2026-11-19T07:00:00Z' })])
    show()
    expect(await screen.findByText('One task finished. Enjoy the rest of it.')).toBeTruthy()
    expect(scene()!.dataset.playing).toBeUndefined()
    await advance(3000)
    expect(mocks.playFinishSound).not.toHaveBeenCalled()
  })

  it('plays once a day, also after reopening the last task', async () => {
    serve([task({})])
    show()
    await screen.findByText('Call the bank')
    fireEvent.click(check('Call the bank'))
    await advance(6000)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reopen Call the bank' }))
    await advance(100)
    expect(scene()).toBeNull()

    fireEvent.click(check('Call the bank'))
    await advance(1000)
    expect(scene()).not.toBeNull()
    expect(scene()!.dataset.playing).toBeUndefined()
  })

  it('takes the finish back when saving fails, and plays it on the retry', async () => {
    serve([task({})])
    mocks.toggleTask.mockRejectedValueOnce(new Error('Offline'))
    show()
    await screen.findByText('Call the bank')
    fireEvent.click(check('Call the bank'))
    await advance(1200)
    expect(screen.getByRole('alert').textContent).toContain('Offline')
    expect(scene()).toBeNull()
    expect(check('Call the bank')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await advance(1200)
    expect(scene()!.dataset.playing).toBe('true')
  })

  it('does not celebrate moving the last task away', async () => {
    // The menu opens on its own timers.
    vi.useRealTimers()
    serve([task({})])
    const actor = userEvent.setup()
    show()
    await actor.click(await screen.findByRole('button', { name: 'More for Call the bank' }))
    await actor.click(await screen.findByRole('menuitem', { name: 'Move to tomorrow' }))
    expect(await screen.findByText('Nothing due today.')).toBeTruthy()
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Moved to tomorrow', expect.anything()))
    expect(scene()).toBeNull()
  })

  it('has no finish in Work, where the list is one project', async () => {
    serve([task({})])
    render(<TaskList userId="user-1" today={TODAY} timezone="UTC" projectId="p" awardCompletionXp={false} />)
    await screen.findByText('Call the bank')
    fireEvent.click(check('Call the bank'))
    await advance(1200)
    expect(scene()).toBeNull()
    expect(screen.getByRole('region', { name: 'Done today' })).toBeTruthy()
  })
})
