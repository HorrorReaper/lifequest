import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }))
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: 'dark', setTheme: () => {} }),
}))

import { useUserStore } from '@/lib/stores/user-store'
import { JournalComplete } from './journal-complete'

const streak = { from: 1, to: 2, usedFreeze: false, bonusXp: 0 }
const challengeDay = {
  enrollmentId: 'enrollment-1',
  challengeTitle: '30 days of calm',
  dayNumber: 3,
  totalDays: 30,
  challengeCompleted: false,
}

beforeEach(() => {
  useUserStore.setState({ pendingStreak: null, pendingChallengeDay: null, pendingLevelUp: null })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** Lets the delayed live-region text (and the focus move) happen. */
function settle() {
  act(() => {
    vi.advanceTimersByTime(150)
  })
}

function renderPage(props: Partial<React.ComponentProps<typeof JournalComplete>> = {}) {
  return render(
    <JournalComplete icon="🌙" templateName="Evening Review" xpEarned={25} mode="new" {...props} />
  )
}

function column() {
  return screen.getByTestId('journal-complete')
}

describe('JournalComplete', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('celebrates a new entry with its name, text, XP and burst', () => {
    renderPage()
    expect(screen.getByText('Reflection saved')).toBeTruthy()
    expect(screen.getByText('Evening Review complete')).toBeTruthy()
    expect(
      screen.getByText("Your journal entry is stored. Take the next useful action when you're ready.")
    ).toBeTruthy()
    expect(screen.getByText('+25 XP')).toBeTruthy()
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
  })

  it('offers the journal and the dashboard after a new entry', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Journal' }))
    expect(nav.push).toHaveBeenLastCalledWith('/journal')
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }))
    expect(nav.push).toHaveBeenLastCalledWith('/dashboard')
  })

  it('offers the return destination instead of the dashboard when there is one', () => {
    renderPage({ returnTo: { href: '/plan', label: 'Back to plan' } })
    expect(screen.queryByRole('button', { name: 'Dashboard' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to plan' }))
    expect(nav.push).toHaveBeenLastCalledWith('/plan')
  })

  it('welcomes a first entry with the three next steps and one way on', () => {
    renderPage({ mode: 'first' })
    expect(screen.getByText('Your first reflection is saved')).toBeTruthy()
    expect(screen.getByText('Tasks & habits')).toBeTruthy()
    expect(screen.getByText('Come back tomorrow')).toBeTruthy()
    expect(screen.getByText('Gear for your avatar')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Back to Journal' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'See your dashboard' }))
    expect(nav.push).toHaveBeenLastCalledWith('/dashboard?welcome=1')
  })

  it('keeps an edit quiet: no XP, no burst, no glow, no pulse', () => {
    renderPage({ mode: 'edit' })
    expect(screen.getByText('Changes saved')).toBeTruthy()
    expect(screen.getByText('Evening Review updated')).toBeTruthy()
    expect(screen.queryByText(/^\+\d+ XP$/)).toBeNull()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByTestId('celebration-ring-pulse')).toBeNull()
    settle()
    expect(screen.getByRole('status').textContent).toBe('Changes saved.')
  })

  it('leaves the XP out when none was earned', () => {
    renderPage({ xpEarned: 0 })
    expect(screen.queryByText(/^\+\d+ XP$/)).toBeNull()
    settle()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved.')
  })

  it('fills the live region a moment after the page starts, not on mount', () => {
    renderPage()
    expect(screen.getByRole('status').textContent).toBe('')
    settle()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved. +25 XP')
  })

  it('moves focus to the title once the page plays', () => {
    renderPage()
    settle()
    const title = screen.getByRole('heading', { name: 'Evening Review complete' })
    expect(title.tabIndex).toBe(-1)
    expect(document.activeElement).toBe(title)
  })

  it('does not move focus while a celebration is open', () => {
    useUserStore.setState({ pendingStreak: streak })
    renderPage()
    settle()
    expect(document.activeElement).toBe(document.body)
    act(() => useUserStore.setState({ pendingStreak: null }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Evening Review complete' }))
  })

  it('mounts the ring cluster and the XP count only once it plays', () => {
    useUserStore.setState({ pendingStreak: streak })
    renderPage()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByText('+25 XP')).toBeNull()
    act(() => useUserStore.setState({ pendingStreak: null }))
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
  })

  it('waits while the streak celebration is open, then plays', () => {
    useUserStore.setState({ pendingStreak: streak })
    renderPage()
    expect(column().getAttribute('aria-hidden')).toBe('true')
    expect(column().className).toContain('invisible')
    expect(screen.getByRole('status').textContent).toBe('')

    act(() => useUserStore.setState({ pendingStreak: null }))

    expect(column().getAttribute('aria-hidden')).toBeNull()
    expect(column().className).not.toContain('invisible')
    expect(screen.getByRole('status').textContent).toBe('')
    settle()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved. +25 XP')
  })

  it('waits while a level-up is open', () => {
    useUserStore.setState({ pendingLevelUp: 3 })
    renderPage()
    expect(column().getAttribute('aria-hidden')).toBe('true')

    act(() => useUserStore.setState({ pendingLevelUp: null }))

    expect(column().getAttribute('aria-hidden')).toBeNull()
  })

  it('stays hidden until every chained celebration is cleared', () => {
    useUserStore.setState({ pendingStreak: streak, pendingLevelUp: 3 })
    renderPage()
    expect(column().getAttribute('aria-hidden')).toBe('true')

    act(() => useUserStore.setState({ pendingStreak: null }))
    expect(column().getAttribute('aria-hidden')).toBe('true')
    expect(column().className).toContain('invisible')

    act(() => useUserStore.setState({ pendingLevelUp: null }))
    expect(column().getAttribute('aria-hidden')).toBeNull()
  })

  it('waits while a challenge day celebration is open', () => {
    useUserStore.setState({ pendingChallengeDay: challengeDay })
    renderPage()
    expect(column().getAttribute('aria-hidden')).toBe('true')
    expect(column().className).toContain('invisible')

    act(() => useUserStore.setState({ pendingChallengeDay: null }))
    expect(column().getAttribute('aria-hidden')).toBeNull()
  })

  it('stays shown once it has played', () => {
    renderPage()
    act(() => useUserStore.setState({ pendingLevelUp: 3 }))
    expect(column().getAttribute('aria-hidden')).toBeNull()
    settle()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved. +25 XP')
  })

  it('leads with the next action after a new entry, keeping the other ways on', () => {
    renderPage({ nextAction: { href: '/plan?day=tomorrow', label: 'Plan tomorrow' } })
    const buttons = screen.getAllByRole('button').map((button) => button.textContent)
    expect(buttons.indexOf('Plan tomorrow')).toBeLessThan(buttons.indexOf('Back to Journal'))
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Plan tomorrow' }))
    expect(nav.push).toHaveBeenLastCalledWith('/plan?day=tomorrow')
  })

  it('offers no next action after an edit or a first entry', () => {
    renderPage({ mode: 'edit', nextAction: { href: '/plan?day=tomorrow', label: 'Plan tomorrow' } })
    expect(screen.queryByRole('button', { name: 'Plan tomorrow' })).toBeNull()
    cleanup()
    renderPage({ mode: 'first', nextAction: { href: '/plan?day=tomorrow', label: 'Plan tomorrow' } })
    expect(screen.queryByRole('button', { name: 'Plan tomorrow' })).toBeNull()
  })
})
