import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const saveStreakGoal = vi.fn()
vi.mock('@/lib/personalization', () => ({
  saveStreakGoal: (...args: unknown[]) => saveStreakGoal(...args),
}))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('next/font/google', () => ({ Fraunces: () => ({ className: '', variable: '' }) }))

import { useUserStore } from '@/lib/stores/user-store'
import { StreakGoalRow } from './StreakGoalRow'
import { StreakTrailOverlay } from './StreakTrailOverlay'

const dayOne = { from: 0, to: 1, usedFreeze: false, bonusXp: 0 }
const store = () => useUserStore.getState()
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const title = () => screen.getByRole('heading').textContent

beforeEach(() => {
  saveStreakGoal.mockReset().mockResolvedValue(undefined)
  useUserStore.setState({
    currentStreak: 0,
    streakGoal: null,
    pendingStreak: null,
    pendingStreakGoal: null,
    pendingChallengeDay: null,
    streakTrailOpen: false,
    shellSynced: true,
  })
})
afterEach(cleanup)

describe('StreakTrailOverlay', () => {
  it('celebrates day one, then plants the flag at the stop that was picked', async () => {
    render(<StreakTrailOverlay userId="u1" />)
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => store().notifyStreakExtended(dayOne))
    expect(title()).toBe('Day 1')

    fireEvent.click(button('Pick my first goal'))
    expect(title()).toBe('How far do you want to go first?')
    expect(button('Choose a stop first')).toHaveProperty('disabled', true)

    fireEvent.click(button(/^5 days/))
    expect(button(/^5 days/).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button('Plant my flag'))

    await waitFor(() => expect(title()).toBe('See you tomorrow!'))
    expect(screen.getByText('Day 1 of 5. Reach your flag for +25 XP.')).toBeTruthy()
    expect(saveStreakGoal).toHaveBeenCalledWith({}, 'u1', 5)
    expect(store().streakGoal).toBe(5)

    fireEvent.click(button('Continue'))
    expect(store().pendingStreak).toBeNull()
  })

  it('keeps the last goal as a suggestion on day one, and drops it with "Not now"', () => {
    useUserStore.setState({ streakGoal: 7 })
    render(<StreakTrailOverlay userId="u1" />)
    act(() => store().notifyStreakExtended(dayOne))

    fireEvent.click(button('Pick my first goal'))
    expect(button(/^7 days/).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(button('Not now'))
    expect(store().streakGoal).toBeNull()
    expect(saveStreakGoal).toHaveBeenCalledWith({}, 'u1', null)
    expect(store().pendingStreak).toBeNull()
  })

  it('writes nothing when day one is skipped without a goal', () => {
    render(<StreakTrailOverlay userId="u1" />)
    act(() => store().notifyStreakExtended(dayOne))
    fireEvent.click(button('Not now'))
    expect(saveStreakGoal).not.toHaveBeenCalled()
  })

  it('celebrates the reached goal and stays open while the next one is planted', async () => {
    useUserStore.setState({ streakGoal: 5 })
    render(<StreakTrailOverlay userId="u1" />)
    act(() => store().notifyStreakExtended({ from: 4, to: 5, usedFreeze: false, bonusXp: 25 }))

    expect(title()).toBe('5 days')
    expect(screen.getByText('You reached your flag. +25 XP')).toBeTruthy()

    fireEvent.click(button('Pick the next stop'))
    expect(screen.queryByRole('button', { name: /^5 days/ })).toBeNull()
    fireEvent.click(button(/^14 days/))
    fireEvent.click(button('Plant my flag'))
    await waitFor(() => expect(title()).toBe('See you tomorrow!'))
    expect(store().streakGoal).toBe(14)
  })

  it('stays out of the way on a day without a goal', () => {
    render(<StreakTrailOverlay userId="u1" />)
    act(() => store().notifyStreakExtended({ from: 3, to: 4, usedFreeze: false, bonusXp: 0 }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says so when the flag could not be saved, and lets the user try again', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    saveStreakGoal.mockRejectedValueOnce(new Error('offline'))
    useUserStore.setState({ currentStreak: 3, streakTrailOpen: true })
    render(<StreakTrailOverlay userId="u1" />)

    fireEvent.click(button(/^5 days/))
    fireEvent.click(button('Plant my flag'))

    expect((await screen.findByRole('alert')).textContent).toContain('could not be saved')
    expect(store().streakGoal).toBeNull()
    expect(button('Plant my flag')).toHaveProperty('disabled', false)
    consoleError.mockRestore()
  })

  it('opens from the dashboard row, where the flag can be removed again', async () => {
    useUserStore.setState({ currentStreak: 3, streakGoal: 5 })
    render(
      <>
        <StreakGoalRow streak={3} goal={5} />
        <StreakTrailOverlay userId="u1" />
      </>
    )

    fireEvent.click(button(/^Day 3 of 5/))
    expect(title()).toBe('Day 3 of 5')
    fireEvent.click(button('Move the flag'))
    fireEvent.click(button('Remove my flag'))

    await waitFor(() => expect(store().streakTrailOpen).toBe(false))
    expect(saveStreakGoal).toHaveBeenCalledWith({}, 'u1', null)
    await waitFor(() => expect(screen.queryByText('Day 3 of 5')).toBeNull())
  })
})

describe('StreakGoalRow', () => {
  it('is gone once the goal is reached or the streak broke', () => {
    useUserStore.setState({ currentStreak: 5, streakGoal: 5 })
    const { container } = render(<StreakGoalRow streak={5} goal={5} />)
    expect(container.innerHTML).toBe('')
    act(() => useUserStore.setState({ currentStreak: 0 }))
    expect(container.innerHTML).toBe('')
  })
})
