import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { ThisWeekSection } from '@/components/dashboard/ThisWeekSection'

afterEach(cleanup)

const planHref = '/journal/new/tpl-week'
const planned = (plan: Partial<{ theme: string | null; outcomes: string[] }> = {}) => ({
  state: 'planned' as const,
  plan: { entryId: 'entry-1', theme: 'Finish before starting', outcomes: ['Launch the beta', 'Three workouts'], ...plan },
})

describe('ThisWeekSection', () => {
  it('shows the theme and the outcomes, and links to the Weekly Plan entry', () => {
    render(<ThisWeekSection week={planned()} planHref={planHref} />)
    expect(screen.getByText('Finish before starting')).toBeTruthy()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['1Launch the beta', '2Three workouts'])
    expect(screen.getByRole('link', { name: 'This week' }).getAttribute('href')).toBe('/journal/entry-1')
    expect(screen.queryByText('No plan for this week yet.')).toBeNull()
  })

  it('leaves out a missing theme and an empty list', () => {
    const { container } = render(<ThisWeekSection week={planned({ theme: null })} planHref={planHref} />)
    expect(screen.queryByText('Finish before starting')).toBeNull()
    expect(container.querySelector('p')).toBeNull()
    cleanup()
    render(<ThisWeekSection week={planned({ outcomes: [] })} planHref={planHref} />)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('offers to plan the week while it has no plan', () => {
    render(<ThisWeekSection week={{ state: 'open' }} planHref={planHref} />)
    expect(screen.getByText('No plan for this week yet.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Plan the week' }).getAttribute('href')).toBe(planHref)
  })

  it('asks for nothing with the ritual off, but keeps showing an existing plan', () => {
    const { container } = render(<ThisWeekSection week={{ state: 'open' }} planHref={null} />)
    expect(container.innerHTML).toBe('')
    cleanup()
    render(<ThisWeekSection week={planned()} planHref={null} />)
    expect(screen.getByText('Launch the beta')).toBeTruthy()
  })

  it('renders nothing when the plan is unavailable', () => {
    const { container } = render(<ThisWeekSection week={{ state: 'unavailable' }} planHref={planHref} />)
    expect(container.innerHTML).toBe('')
  })
})
