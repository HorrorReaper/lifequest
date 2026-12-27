import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const saveFocusAnswers = vi.fn()
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ client: true }) }))
vi.mock('@/lib/personalization', () => ({ saveFocusAnswers: (...a: unknown[]) => saveFocusAnswers(...a) }))

import { FocusAreasCard } from './FocusAreasCard'

beforeEach(() => {
  saveFocusAnswers.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('FocusAreasCard', () => {
  it('shows the answer and saves a changed one from the dialog', async () => {
    const user = userEvent.setup()
    render(<FocusAreasCard userId="u" initial={[{ area: 'routine', options: ['day'] }]} />)
    expect(screen.getByText('Keep a routine')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Change' }))
    await user.click(screen.getByRole('button', { name: 'Keep a routine' }))
    await user.click(screen.getByRole('button', { name: 'Boost focus and productivity' }))

    // One page per chosen area, with several answers allowed.
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'What gets in your way?' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'My phone' }))
    await user.click(screen.getByRole('button', { name: 'Low energy' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('button', { name: 'My phone' }).getAttribute('aria-pressed')).toBe('true')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(saveFocusAnswers).toHaveBeenCalledWith({ client: true }, 'u', [{ area: 'focus', options: ['phone', 'energy'] }])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Boost focus and productivity')).toBeTruthy()
    expect(screen.queryByText('Keep a routine')).toBeNull()
  })

  it('says so when nothing is chosen, and can clear an answer', async () => {
    const user = userEvent.setup()
    render(<FocusAreasCard userId="u" initial={[{ area: 'routine', options: ['day'] }]} />)
    await user.click(screen.getByRole('button', { name: 'Change' }))
    await user.click(screen.getByRole('button', { name: 'Keep a routine' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(saveFocusAnswers).toHaveBeenCalledWith({ client: true }, 'u', [])
    await waitFor(() => expect(screen.getByText('Nothing chosen yet.')).toBeTruthy())
  })

  it('keeps the dialog and the old answer when saving fails', async () => {
    saveFocusAnswers.mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    render(<FocusAreasCard userId="u" initial={[]} />)
    await user.click(screen.getByRole('button', { name: 'Choose' }))
    await user.click(screen.getByRole('button', { name: 'Manage stress and anxiety' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not saved/i)
    expect(screen.getByRole('dialog')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.getByText('Nothing chosen yet.')).toBeTruthy())
  })
})
