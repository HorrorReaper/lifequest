import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HabitsSection } from '@/components/dashboard/HabitsSection'
import type { DashboardHabit } from '@/lib/dashboard-habits'
import { calculateHabitCheckInXp } from '@/lib/habit-xp'
import { installLocalStorageStub } from '../../../test/local-storage-stub'

const setHabitLogCompletion = vi.fn()
const applyHabitCheckInReward = vi.fn()
const createHabit = vi.fn()

vi.mock('@/lib/habits', async () => {
  const actual = await vi.importActual<typeof import('@/lib/habits')>('@/lib/habits')
  return {
    ...actual,
    setHabitLogCompletion: (...a: unknown[]) => setHabitLogCompletion(...a),
    createHabit: (...a: unknown[]) => createHabit(...a),
  }
})

vi.mock('@/lib/habit-check-in', () => ({
  applyHabitCheckInReward: (...a: unknown[]) => applyHabitCheckInReward(...a),
}))

const playTickSound = vi.fn()
vi.mock('@/lib/check-sound', () => ({ playTickSound: () => playTickSound() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

function habit(overrides: Partial<DashboardHabit> = {}): DashboardHabit {
  return {
    id: 'habit-1',
    name: 'Meditation',
    emoji: '🧘',
    completed: false,
    streakThroughYesterday: 4,
    skillCategory: null,
    ...overrides,
  }
}

afterEach(cleanup)

beforeEach(() => {
  setHabitLogCompletion.mockReset().mockResolvedValue({})
  applyHabitCheckInReward.mockReset().mockResolvedValue(null)
  createHabit.mockReset().mockResolvedValue({ id: 'new-habit' })
  installLocalStorageStub()
  playTickSound.mockClear()
})

describe('HabitsSection', () => {
  it('lists every habit, not just the next unchecked one', () => {
    render(
      <HabitsSection
        userId="user-1"
        today="2026-08-31"
        habits={[habit(), habit({ id: 'habit-2', name: 'Read' }), habit({ id: 'habit-3', name: 'Walk' })]}
      />
    )

    expect(screen.getByRole('button', { name: /meditation/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /read/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /walk/i })).toBeTruthy()
  })

  it('counts the habits already done today', () => {
    render(
      <HabitsSection
        userId="user-1"
        today="2026-08-31"
        habits={[habit({ completed: true }), habit({ id: 'habit-2', name: 'Read' })]}
      />
    )

    // The number and its unit are styled apart but read as one phrase.
    expect(screen.getByText('of 2 today').parentElement?.textContent).toBe('1 of 2 today')
  })

  it('shows no count while there are no habits', () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[]} />)

    expect(screen.queryByText(/of 0 today/)).toBeNull()
  })

  it('rewards a check-in with the streak through yesterday plus today', async () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit()]} />)

    fireEvent.click(screen.getByRole('button', { name: /meditation/i }))

    await waitFor(() =>
      expect(applyHabitCheckInReward).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ streak: 5, completed: true, wasCompleted: false })
      )
    )
  })

  it('pays what /habits pays for the same streak', async () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit()]} />)

    fireEvent.click(screen.getByRole('button', { name: /meditation/i }))

    await waitFor(() => expect(applyHabitCheckInReward).toHaveBeenCalled())
    const { streak } = applyHabitCheckInReward.mock.calls[0][1]
    // The section never computes XP itself; passing streak = 4 + 1 is what
    // makes calculateHabitCheckInXp agree with the /habits path.
    expect(calculateHabitCheckInXp(streak).xp).toBe(calculateHabitCheckInXp(5).xp)
  })

  it('plays the tick sound for a check-in, not for taking one back', () => {
    const { unmount } = render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit()]} />)
    fireEvent.click(screen.getByRole('button', { pressed: false }))
    expect(playTickSound).toHaveBeenCalledTimes(1)
    unmount()

    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit({ completed: true })]} />)
    fireEvent.click(screen.getByRole('button', { pressed: true }))
    expect(playTickSound).toHaveBeenCalledTimes(1)
  })

  it('reverses the reward when unchecking', async () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit({ completed: true })]} />)

    fireEvent.click(screen.getByRole('button', { name: /meditation/i }))

    await waitFor(() =>
      expect(applyHabitCheckInReward).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ completed: false, wasCompleted: true })
      )
    )
  })

  it('rolls the row back and explains when the write fails', async () => {
    setHabitLogCompletion.mockRejectedValue(new Error('offline'))
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit()]} />)

    const row = screen.getByRole('button', { name: /meditation/i })
    fireEvent.click(row)

    await waitFor(() => expect(screen.getByText('offline')).toBeTruthy())
    expect(row.getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps the check-in when only the reward fails', async () => {
    applyHabitCheckInReward.mockRejectedValue(new Error('rpc down'))
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit()]} />)

    const row = screen.getByRole('button', { name: /meditation/i })
    fireEvent.click(row)

    await waitFor(() => expect(row.getAttribute('aria-pressed')).toBe('true'))
    expect(screen.queryByText('rpc down')).toBeNull()
  })

  it('offers a way to start when there are no habits', () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[]} />)

    expect(screen.getByRole('button', { name: /add habit/i })).toBeTruthy()
  })

  it('opens the create dialog in place instead of routing to the habit list', async () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[]} />)

    expect(screen.queryByLabelText('Name')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /add habit/i }))

    await waitFor(() => expect(screen.getByLabelText('Name')).toBeTruthy())
  })

  it('can add a habit even when some already exist', async () => {
    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[habit()]} />)

    fireEvent.click(screen.getByRole('button', { name: /add habit/i }))

    await waitFor(() => expect(screen.getByLabelText('Name')).toBeTruthy())
  })

  it('appends the new habit to the end of the existing order', async () => {
    render(
      <HabitsSection
        userId="user-1"
        today="2026-08-31"
        habits={[habit(), habit({ id: 'habit-2', name: 'Read' })]}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /add habit/i }))
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeTruthy())
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Walk' } })
    fireEvent.submit(screen.getByLabelText('Name').closest('form') as HTMLFormElement)

    await waitFor(() =>
      expect(createHabit).toHaveBeenCalledWith(
        expect.anything(),
        'user-1',
        expect.objectContaining({ name: 'Walk', sortOrder: 2 })
      )
    )
  })

  it('surfaces a duplicate name rather than failing silently', async () => {
    const { DuplicateHabitError } = await import('@/lib/habits')
    createHabit.mockRejectedValue(new DuplicateHabitError())

    render(<HabitsSection userId="user-1" today="2026-08-31" habits={[]} />)

    fireEvent.click(screen.getByRole('button', { name: /add habit/i }))
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeTruthy())
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Meditation' } })
    fireEvent.submit(screen.getByLabelText('Name').closest('form') as HTMLFormElement)

    await waitFor(() =>
      expect(screen.getByText(/already exists/i)).toBeTruthy()
    )
  })

  it('lists the habits still open above the ones already done', () => {
    render(
      <HabitsSection
        userId="user-1"
        today="2026-08-31"
        habits={[
          habit({ completed: true }),
          habit({ id: 'habit-2', name: 'Read' }),
          habit({ id: 'habit-3', name: 'Walk' }),
        ]}
      />
    )

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Read'),
      expect.stringContaining('Walk'),
      expect.stringContaining('Meditation'),
    ])
  })

  it('drops a habit below the open ones as soon as it is ticked off', async () => {
    render(
      <HabitsSection
        userId="user-1"
        today="2026-08-31"
        habits={[habit(), habit({ id: 'habit-2', name: 'Read' })]}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /meditation/i }))

    await waitFor(() =>
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        expect.stringContaining('Read'),
        expect.stringContaining('Meditation'),
      ])
    )
  })

  describe('when the last habit of the day is ticked off', () => {
    const twoHabits = () => [
      habit({ completed: true }),
      habit({ id: 'habit-2', name: 'Read' }),
    ]
    const status = () => screen.getByRole('status')

    it('swaps the count for "All done today" and announces it', async () => {
      render(<HabitsSection userId="user-1" today="2026-08-31" habits={twoHabits()} />)
      expect(screen.queryByText('All done today')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: /read/i }))

      expect(screen.getByText('All done today')).toBeTruthy()
      expect(screen.queryByText('of 2 today')).toBeNull()
      expect(status().textContent).toBe('All habits done today')
      await waitFor(() => expect(setHabitLogCompletion).toHaveBeenCalled())
    })

    it('shows the finished day without celebrating it again on load', () => {
      render(
        <HabitsSection
          userId="user-1"
          today="2026-08-31"
          habits={[habit({ completed: true }), habit({ id: 'habit-2', name: 'Read', completed: true })]}
        />
      )

      expect(screen.getByText('All done today')).toBeTruthy()
      expect(status().textContent).toBe('')
    })

    it('celebrates once a day, not again after unticking and reticking', async () => {
      render(<HabitsSection userId="user-1" today="2026-08-31" habits={twoHabits()} />)
      const read = screen.getByRole('button', { name: /read/i })

      fireEvent.click(read)
      await waitFor(() => expect(read.hasAttribute('disabled')).toBe(false))
      fireEvent.click(read)
      await waitFor(() => expect(screen.queryByText('All done today')).toBeNull())
      await waitFor(() => expect(read.hasAttribute('disabled')).toBe(false))
      // Let the first celebration's announcement run out.
      await waitFor(() => expect(status().textContent).toBe(''), { timeout: 3000 })

      fireEvent.click(read)
      expect(screen.getByText('All done today')).toBeTruthy()
      expect(status().textContent).toBe('')
    })

    it('gives the celebration back when the check-in fails to save', async () => {
      setHabitLogCompletion.mockRejectedValueOnce(new Error('offline'))
      render(<HabitsSection userId="user-1" today="2026-08-31" habits={twoHabits()} />)
      const read = screen.getByRole('button', { name: /read/i })

      fireEvent.click(read)
      await waitFor(() => expect(screen.getByText('offline')).toBeTruthy())
      expect(screen.queryByText('All done today')).toBeNull()
      expect(status().textContent).toBe('')

      fireEvent.click(read)
      expect(status().textContent).toBe('All habits done today')
      await waitFor(() => expect(setHabitLogCompletion).toHaveBeenCalledTimes(2))
    })
  })
})
