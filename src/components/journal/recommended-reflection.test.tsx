import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { RecommendedReflection } from '@/components/journal/recommended-reflection'
import type { JournalTemplate } from '@/lib/types'

const template: JournalTemplate = {
  id: 'template-1',
  user_id: null,
  name: 'Evening Review',
  description: 'Close the loop before you switch off.',
  entry_type: 'evening',
  icon: '🌙',
  is_default: true,
  is_system: true,
  xp_reward: 25,
  sort_order: 0,
  is_active: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
}

afterEach(cleanup)

describe('RecommendedReflection', () => {
  it('presents the template and starts it', () => {
    render(<RecommendedReflection template={template} isRepeat={false} completedToday={0} />)

    expect(screen.getByRole('heading', { name: 'Evening Review' })).toBeTruthy()
    expect(screen.getByText('Recommended now')).toBeTruthy()
    expect(screen.getByText('Close the loop before you switch off.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Start · +25 XP' }).getAttribute('href')).toBe(
      '/journal/new/template-1'
    )
  })

  it('says so when the reflection was already written today', () => {
    render(<RecommendedReflection template={template} isRepeat completedToday={1} />)

    expect(screen.getByText('Reflect again')).toBeTruthy()
    expect(screen.queryByText('Recommended now')).toBeNull()
  })

  it('falls back to a general description', () => {
    render(
      <RecommendedReflection
        template={{ ...template, description: null }}
        isRepeat={false}
        completedToday={0}
      />
    )

    expect(screen.getByText('Begin a focused reflection for today.')).toBeTruthy()
  })

  it('counts what is saved today, and stays quiet at zero', () => {
    const { rerender } = render(
      <RecommendedReflection template={template} isRepeat={false} completedToday={0} />
    )
    expect(screen.queryByText(/already saved today/)).toBeNull()

    rerender(<RecommendedReflection template={template} isRepeat={false} completedToday={1} />)
    expect(screen.getByText('1 reflection already saved today')).toBeTruthy()

    rerender(<RecommendedReflection template={template} isRepeat={false} completedToday={2} />)
    expect(screen.getByText('2 reflections already saved today')).toBeTruthy()
  })
})
