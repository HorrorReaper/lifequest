import { describe, expect, it } from 'vitest'
import { heroSceneFor, sceneLine } from '@/lib/hero-scene'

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

  it('has it jog during Exercise and rest during a Break', () => {
    expect(heroSceneFor([block({ category: 'exercise', title: 'Run' })]).kind).toBe('exercise')
    expect(heroSceneFor([block({ category: 'break', title: 'Coffee' })]).kind).toBe('break')
  })

  it('stays on the trail with no plan, between blocks, and for categories without a scene', () => {
    expect(heroSceneFor([])).toEqual({ kind: 'trail' })
    expect(heroSceneFor([block({ isCurrent: false })])).toEqual({ kind: 'trail' })
    for (const category of ['meeting', 'personal', 'other'] as const) {
      expect(heroSceneFor([block({ category })])).toEqual({ kind: 'trail' })
    }
  })

  it('finds the running block with a scene among others, and trims its time to HH:mm', () => {
    const scene = heroSceneFor([
      block({ category: 'meeting', title: 'Stand-up' }),
      block({ category: 'exercise', isCurrent: false }),
      block({ title: '  Write chapter 3 ', endTime: '11:30:00' }),
    ])
    expect(scene).toEqual({ kind: 'office', title: 'Write chapter 3', until: '11:30' })
  })
})

describe('sceneLine', () => {
  it('names the block and its end, time first, and says nothing on the plain trail', () => {
    expect(sceneLine({ kind: 'office', title: 'Pitch deck', until: '16:00' })).toBe(
      'Deep work until 16:00: Pitch deck'
    )
    expect(sceneLine({ kind: 'exercise', title: 'Run', until: '18:30' })).toBe('Exercise until 18:30: Run')
    expect(sceneLine({ kind: 'break', title: '', until: '15:30' })).toBe('Break until 15:30')
    expect(sceneLine({ kind: 'trail' })).toBeNull()
  })
})
