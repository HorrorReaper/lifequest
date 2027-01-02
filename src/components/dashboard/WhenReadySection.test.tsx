import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))

const createGoal = vi.fn()
vi.mock('@/lib/goals', async () => {
  const actual = await vi.importActual<typeof import('@/lib/goals')>('@/lib/goals')
  return { ...actual, createGoal: (...args: unknown[]) => createGoal(...args) }
})

import { WhenReadySection } from '@/components/dashboard/WhenReadySection'

const all = { userId: 'user-1', weekPlanHref: '/journal/new/tpl-week', offerGoal: true, offerMetric: true }

function fillGoal(title: string) {
  fireEvent.change(screen.getByLabelText('Goal'), { target: { value: title } })
  fireEvent.submit(screen.getByLabelText('Goal').closest('form')!)
}

beforeEach(() => {
  refresh.mockClear()
  createGoal.mockReset()
  window.history.replaceState(null, '', '/dashboard')
})
afterEach(cleanup)

describe('WhenReadySection', () => {
  it('offers every empty section in one list', () => {
    render(<WhenReadySection {...all} />)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Plan the week',
      'Set a goal',
      'Track a number',
    ])
    expect(screen.getByRole('link', { name: 'Plan the week' }).getAttribute('href')).toBe('/journal/new/tpl-week')
  })

  it('offers only what is still empty, and nothing at all when nothing is', () => {
    const { container, rerender } = render(<WhenReadySection {...all} weekPlanHref={null} offerGoal={false} />)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Track a number'])
    rerender(<WhenReadySection {...all} weekPlanHref={null} offerGoal={false} offerMetric={false} />)
    expect(container.innerHTML).toBe('')
  })

  it('opens the metric dialog', () => {
    render(<WhenReadySection {...all} />)
    fireEvent.click(screen.getByRole('button', { name: 'Track a number' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('creates a goal and goes to it once the page has it', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    createGoal.mockResolvedValue({ id: 'goal-1' })
    const page = (hasGoal: boolean) => (
      <>
        {hasGoal && <div id="goals">Read 12 books</div>}
        <WhenReadySection {...all} offerGoal={!hasGoal} />
      </>
    )
    const { rerender } = render(page(false))

    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }))
    fillGoal('Read 12 books')
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
    expect(createGoal).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.objectContaining({ title: 'Read 12 books' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(scrollIntoView).not.toHaveBeenCalled()

    rerender(page(true))
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('goals'))
  })

  it('keeps the form open with a message when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    createGoal.mockRejectedValue(new Error('offline'))
    render(<WhenReadySection {...all} />)
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }))
    fillGoal('Read 12 books')
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not create this goal/i)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('opens the goal form for a link to it, and drops the parameter when it closes', () => {
    window.history.replaceState(null, '', '/dashboard?goal=new#goals')
    render(<WhenReadySection {...all} goalFormRequested />)
    expect(screen.getByLabelText('Goal')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('#goals')
    // So that following the same link again is a change, and opens the form.
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('opens the goal form when the link is followed from the dashboard itself', () => {
    const { rerender } = render(<WhenReadySection {...all} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(<WhenReadySection {...all} goalFormRequested />)
    expect(screen.getByLabelText('Goal')).toBeTruthy()
  })
})
