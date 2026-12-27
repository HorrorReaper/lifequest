import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const saveFocusAreas = vi.fn()
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ client: true }) }))
vi.mock('@/lib/personalization', () => ({ saveFocusAreas: (...a: unknown[]) => saveFocusAreas(...a) }))

import { FocusAreasCard } from './FocusAreasCard'

beforeEach(() => {
  saveFocusAreas.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('FocusAreasCard', () => {
  it('shows the answer and saves a changed one from the dialog', async () => {
    const user = userEvent.setup()
    render(<FocusAreasCard userId="u" initial={['sleep']} />)
    expect(screen.getByText('Sleep better')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Change' }))
    await user.click(screen.getByRole('button', { name: 'Sleep better' }))
    await user.click(screen.getByRole('button', { name: 'Stay focused' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(saveFocusAreas).toHaveBeenCalledWith({ client: true }, 'u', ['focus'])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Stay focused')).toBeTruthy()
    expect(screen.queryByText('Sleep better')).toBeNull()
  })

  it('says so when nothing is chosen, and can clear an answer', async () => {
    const user = userEvent.setup()
    render(<FocusAreasCard userId="u" initial={['sleep']} />)
    await user.click(screen.getByRole('button', { name: 'Change' }))
    await user.click(screen.getByRole('button', { name: 'Sleep better' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(saveFocusAreas).toHaveBeenCalledWith({ client: true }, 'u', [])
    await waitFor(() => expect(screen.getByText('Nothing chosen yet.')).toBeTruthy())
  })

  it('keeps the dialog and the old answer when saving fails', async () => {
    saveFocusAreas.mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    render(<FocusAreasCard userId="u" initial={[]} />)
    await user.click(screen.getByRole('button', { name: 'Choose' }))
    await user.click(screen.getByRole('button', { name: 'Less stress' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not saved/i)
    expect(screen.getByRole('dialog')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.getByText('Nothing chosen yet.')).toBeTruthy())
  })
})
