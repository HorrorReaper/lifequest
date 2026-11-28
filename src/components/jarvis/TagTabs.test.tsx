import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TagTabs } from './TagTabs'

afterEach(cleanup)

describe('TagTabs', () => {
  it('links both views and marks the active one', () => {
    render(<TagTabs active="kalender" />)
    const plan = screen.getByRole('link', { name: 'Plan' })
    const kalender = screen.getByRole('link', { name: 'Kalender' })
    expect(plan.getAttribute('href')).toBe('/jarvis/tag?ansicht=plan')
    expect(kalender.getAttribute('href')).toBe('/jarvis/tag?ansicht=kalender')
    expect(kalender.getAttribute('aria-current')).toBe('page')
    expect(plan.getAttribute('aria-current')).toBeNull()
  })
})
