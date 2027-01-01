import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }))
vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))

import type { EveningRecap } from '@/lib/evening-recap'
import { useUserStore } from '@/lib/stores/user-store'
import { EveningRecapPage } from './EveningRecapPage'

const recap: EveningRecap = {
  title: 'You checked off “Evening walk”.',
  text: 'Your main focus is still open. It will be there when you plan tomorrow.',
  facts: [
    { kind: 'done', title: 'Evening walk', detail: 'Habit' },
    { kind: 'open', title: 'Finish the pitch deck', detail: 'Suggested for tomorrow' },
  ],
  tomorrow: 'Just the first three slides',
}
const planTomorrow = { href: '/plan?day=tomorrow', label: 'Plan tomorrow' }

function renderPage(props: Partial<React.ComponentProps<typeof EveningRecapPage>> = {}) {
  return render(
    <EveningRecapPage recap={recap} templateName="Evening Review" xpEarned={25} nextAction={planTomorrow} {...props} />
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  nav.push.mockClear()
  useUserStore.setState({ pendingStreak: null, pendingChallengeDay: null, pendingLevelUp: null })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('EveningRecapPage', () => {
  it('tells the day back and tells done from open without relying on the icon', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(recap.title)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Done:Evening walkHabit',
      'Open:Finish the pitch deckSuggested for tomorrow',
    ])
    expect(screen.getByText('Just the first three slides')).toBeTruthy()
  })

  it('leads to planning tomorrow, with the dashboard below', () => {
    renderPage()
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Plan tomorrow', 'Dashboard'])
    fireEvent.click(screen.getByRole('button', { name: 'Plan tomorrow' }))
    expect(nav.push).toHaveBeenLastCalledWith('/plan?day=tomorrow')
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }))
    expect(nav.push).toHaveBeenLastCalledWith('/dashboard')
  })

  it('keeps one button when there is nothing to plan', () => {
    renderPage({ nextAction: null, returnTo: { href: '/challenges/1', label: 'Back to the challenge' } })
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Back to the challenge'])
  })

  it('leaves out the list, the words for tomorrow and the XP when there are none', () => {
    renderPage({ recap: { title: 'You took a moment to look back.', text: null, facts: [], tomorrow: null }, xpEarned: 0 })
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByText('Your words for tomorrow')).toBeNull()
    expect(screen.queryByText(/XP/)).toBeNull()
  })

  it('waits behind a celebration, then takes the focus and announces itself', () => {
    useUserStore.setState({ pendingLevelUp: 3 })
    renderPage()
    expect(screen.getByTestId('evening-recap').getAttribute('aria-hidden')).toBe('true')
    act(() => useUserStore.setState({ pendingLevelUp: null }))
    expect(screen.getByTestId('evening-recap').getAttribute('aria-hidden')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
    act(() => vi.advanceTimersByTime(150))
    expect(screen.getByRole('status').textContent).toBe('Evening Review saved. +25 XP')
  })
})
