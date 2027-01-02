import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { QuestDashboardWidget } from '@/components/quests/QuestDashboardWidget'
import type { CustomQuest, DefaultQuestWithStatus } from '@/lib/quests'

const claimable = { key: 'first_entry', title: 'First Entry', xp: 50, coins: 20, status: 'claimable' } as DefaultQuestWithStatus
const custom = { id: 'q-1', title: 'Call grandma', xp_reward: 20, coin_reward: 5 } as CustomQuest

afterEach(cleanup)

describe('QuestDashboardWidget', () => {
  it('shows what can be claimed and the own quests still running', () => {
    render(<QuestDashboardWidget claimable={[claimable]} activeCustom={[custom]} />)
    expect(screen.getByText('First Entry')).toBeTruthy()
    expect(screen.getByText('Ready to claim')).toBeTruthy()
    expect(screen.getByText('Call grandma')).toBeTruthy()
  })

  it('renders nothing when there is neither', () => {
    const { container } = render(<QuestDashboardWidget claimable={[]} activeCustom={[]} />)
    expect(container.innerHTML).toBe('')
  })
})
