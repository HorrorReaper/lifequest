import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const redirect = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ redirect }))

afterEach(cleanup)

describe('JARVIS Systeme routes', () => {
  it('redirects the old Automationen and Assistent routes to Systeme', async () => {
    const automations = (await import('./automations/page')).default
    const assistant = (await import('./assistant/page')).default
    automations()
    assistant()
    expect(redirect).toHaveBeenNthCalledWith(1, '/jarvis/systeme')
    expect(redirect).toHaveBeenNthCalledWith(2, '/jarvis/systeme')
  })

  it('shows both coming-soon panels on Systeme', async () => {
    const Systeme = (await import('./systeme/page')).default
    render(<Systeme />)
    expect(screen.getByRole('heading', { name: 'Automationen' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Assistent' })).toBeTruthy()
    expect(screen.getAllByText('Demnächst')).toHaveLength(2)
  })
})
