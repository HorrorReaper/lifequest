import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const redirect = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ redirect }))

afterEach(cleanup)

describe('JARVIS Systeme routes', () => {
  it('redirects the old Automationen route to Systeme and the old Assistent route to the assistant', async () => {
    const automations = (await import('./automations/page')).default
    const assistant = (await import('./assistant/page')).default
    automations()
    assistant()
    expect(redirect).toHaveBeenNthCalledWith(1, '/jarvis/systeme')
    expect(redirect).toHaveBeenNthCalledWith(2, '/jarvis/systeme/assistent')
  })

  it('shows Automationen as coming soon and links to the assistant', async () => {
    const Systeme = (await import('./systeme/page')).default
    render(<Systeme />)
    expect(screen.getByRole('heading', { name: 'Automationen' })).toBeTruthy()
    expect(screen.getAllByText('Demnächst')).toHaveLength(1)
    const link = screen.getByRole('link', { name: /Assistent/ })
    expect(link.getAttribute('href')).toBe('/jarvis/systeme/assistent')
    expect(screen.getByText('Öffnen')).toBeTruthy()
  })
})
