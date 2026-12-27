import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultShellStats } from '@/lib/shell-stats'
import { useUserStore } from '@/lib/stores/user-store'

vi.mock('next/font/google', () => ({ Fraunces: () => ({ className: 'font-fraunces' }) }))
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: 'trail', setTheme: () => {} }),
}))

import { ProfileHero } from './ProfileHero'

const initial = useUserStore.getState()
beforeEach(() => useUserStore.setState(initial, true))
afterEach(cleanup)

const stats = { ...getDefaultShellStats(), totalXp: 7117, streak: 2, coins: 1493 }

function show(over: Partial<Parameters<typeof ProfileHero>[0]> = {}) {
  return render(
    <ProfileHero username="Alex" stats={stats} bestStreak={12} memberSince="June 2026" {...over} />
  )
}

describe('ProfileHero', () => {
  it('shows name, level, the way to the next level and the three facts', () => {
    show()
    expect(screen.getByRole('heading', { name: 'Alex' })).toBeTruthy()
    expect(screen.getByText('Level 16')).toBeTruthy()
    expect(screen.getByText('533 XP to level 17')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'XP progress to level 17' })).toBeTruthy()
    expect(screen.getByText('2 days')).toBeTruthy()
    expect(screen.getByText('12 days')).toBeTruthy()
    expect(screen.getByText('June 2026')).toBeTruthy()
  })

  it('does not mention the City', () => {
    const { container } = show()
    expect(container.textContent).not.toMatch(/city|village|town|metropolis|capital/i)
  })

  it('says "day" for a streak of one and names a player without a username', () => {
    show({ username: null, stats: { ...stats, streak: 1 }, bestStreak: 1 })
    expect(screen.getAllByText('1 day')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Adventurer' })).toBeTruthy()
  })

  it('never shows a best streak below the current one', () => {
    show({ stats: { ...stats, streak: 13 }, bestStreak: 12 })
    expect(screen.getAllByText('13 days')).toHaveLength(2)
  })

  it('puts on gear equipped in the picker below without a reload', () => {
    const { container } = show()
    const before = container.querySelector('[data-slot="profile-avatar"]')!.innerHTML
    act(() => {
      useUserStore.getState().syncShell(stats)
      useUserStore.getState().setEquippedItems({ ...stats.equippedItems, hat: 'sun-hat' })
    })
    expect(container.querySelector('[data-slot="profile-avatar"]')!.innerHTML).not.toBe(before)
  })
})
