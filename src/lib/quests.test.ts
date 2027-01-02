import { describe, expect, it } from 'vitest'
import { annotateDefaultQuests } from '@/lib/quests'

const stats = { totalEntries: 1, bestStreak: 1, totalBuildings: 0, level: 1 }

describe('annotateDefaultQuests', () => {
  it('does not offer quests for the hidden City', () => {
    const keys = annotateDefaultQuests(stats, [], {}).map((quest) => quest.key)
    expect(keys).toContain('first_entry')
    expect(keys).not.toContain('first_building')
    expect(keys).not.toContain('buildings_5')
  })

  it('keeps a City quest someone already claimed', () => {
    const quest = annotateDefaultQuests(stats, ['first_building'], {
      first_building: '2026-06-01T10:00:00Z',
    }).find((item) => item.key === 'first_building')
    expect(quest).toMatchObject({ status: 'claimed', completedAt: '2026-06-01T10:00:00Z' })
  })
})
