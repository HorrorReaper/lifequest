import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NavRail } from './NavRail'

const pathname = vi.hoisted(() => ({ value: '/jarvis' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }))

afterEach(cleanup)

describe('NavRail', () => {
  it('lists the five screens in German', () => {
    render(<NavRail />)
    for (const label of ['Home', 'Tag', 'Fokus', 'Aufgaben', 'Systeme']) {
      expect(screen.getByRole('link', { name: label })).toBeTruthy()
    }
    expect(screen.getAllByRole('link')).toHaveLength(5)
  })

  it('marks Tag and Systeme as current on their routes', () => {
    pathname.value = '/jarvis/tag'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Tag' }).getAttribute('aria-current')).toBe('page')
    cleanup()
    pathname.value = '/jarvis/systeme'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Systeme' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Systeme' }).getAttribute('href')).toBe('/jarvis/systeme')
  })

  it('marks only Home as current on /jarvis', () => {
    pathname.value = '/jarvis'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Fokus' }).getAttribute('aria-current')).toBeNull()
  })

  it('marks a nested screen as current', () => {
    pathname.value = '/jarvis/tasks'
    render(<NavRail />)
    expect(screen.getByRole('link', { name: 'Aufgaben' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull()
  })

  it('sizes the links to the rail, not to a fixed width that overflows its border', () => {
    render(<NavRail />)
    for (const link of screen.getAllByRole('link')) {
      expect(link.className).toContain('w-full')
      expect(link.className).not.toContain('w-24')
    }
  })
})
