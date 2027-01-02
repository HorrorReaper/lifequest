import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { ThisWeekSection } from '@/components/dashboard/ThisWeekSection'

afterEach(cleanup)

const planned = (plan: Partial<{ theme: string | null; outcomes: string[] }> = {}) => ({
  state: 'planned' as const,
  plan: { entryId: 'entry-1', theme: 'Finish before starting', outcomes: ['Launch the beta', 'Three workouts'], ...plan },
})

describe('ThisWeekSection', () => {
  it('shows the theme and the outcomes, and links to the Weekly Plan entry', () => {
    render(<ThisWeekSection week={planned()} />)
    expect(screen.getByText('Finish before starting')).toBeTruthy()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['1Launch the beta', '2Three workouts'])
    expect(screen.getByRole('link', { name: 'This week' }).getAttribute('href')).toBe('/journal/entry-1')
  })

  it('leaves out a missing theme and an empty list', () => {
    const { container } = render(<ThisWeekSection week={planned({ theme: null })} />)
    expect(screen.queryByText('Finish before starting')).toBeNull()
    expect(container.querySelector('p')).toBeNull()
    cleanup()
    render(<ThisWeekSection week={planned({ outcomes: [] })} />)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('renders nothing without a plan, or when the plan is unavailable', () => {
    const { container, rerender } = render(<ThisWeekSection week={{ state: 'open' }} />)
    expect(container.innerHTML).toBe('')
    rerender(<ThisWeekSection week={{ state: 'unavailable' }} />)
    expect(container.innerHTML).toBe('')
  })
})
