import { describe, expect, it } from 'vitest'
import { heroSceneFor } from '@/lib/hero-scene'

const block = (overrides: Partial<Parameters<typeof heroSceneFor>[0][number]> = {}) => ({
  title: 'Pitch deck',
  category: 'deep_work' as const,
  endTime: '16:00',
  isCurrent: true,
  ...overrides,
})

describe('heroSceneFor', () => {
  it('moves the hiker into the office while a Deep Work block runs', () => {
    expect(heroSceneFor([block()])).toEqual({ kind: 'office', title: 'Pitch deck', until: '16:00' })
  })

  it('stays on the trail with no plan, between blocks, and for other categories', () => {
    expect(heroSceneFor([])).toEqual({ kind: 'trail' })
    expect(heroSceneFor([block({ isCurrent: false })])).toEqual({ kind: 'trail' })
    for (const category of ['meeting', 'break', 'personal', 'exercise', 'other'] as const) {
      expect(heroSceneFor([block({ category })])).toEqual({ kind: 'trail' })
    }
  })

  it('finds the running Deep Work block among others, and trims its time to HH:mm', () => {
    const scene = heroSceneFor([
      block({ category: 'meeting', title: 'Stand-up' }),
      block({ title: '  Write chapter 3 ', endTime: '11:30:00' }),
    ])
    expect(scene).toEqual({ kind: 'office', title: 'Write chapter 3', until: '11:30' })
  })
})
