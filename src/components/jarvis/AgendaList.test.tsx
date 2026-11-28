import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgendaDay } from '@/lib/jarvis/agenda'
import { AgendaList } from './AgendaList'

afterEach(cleanup)

const days: AgendaDay[] = [
  {
    date: '2026-11-28',
    label: 'Heute',
    secondary: 'Sa, 28.11.',
    entries: [
      { kind: 'plan', id: 'p', label: 'Tagesplan · 2 Blöcke · 08:00–18:00' },
      { kind: 'occasion', id: 'o', label: 'Geburtstag · Anna' },
      { kind: 'task', id: 't1', label: 'Steuer', done: false },
      { kind: 'task', id: 't2', label: 'Altes', done: true },
    ],
  },
  { date: '2026-11-29', label: 'Morgen', secondary: 'So, 29.11.', entries: [] },
]

describe('AgendaList', () => {
  it('groups entries under day headings', () => {
    render(<AgendaList days={days} occasionsAvailable />)
    expect(screen.getByRole('heading', { name: 'Heute · Sa, 28.11.' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Morgen · So, 29.11.' })).toBeTruthy()
    expect(screen.getByText('Geburtstag · Anna')).toBeTruthy()
    expect(screen.getByText('Altes').closest('li')?.getAttribute('data-done')).toBe('true')
  })

  it('marks empty days and missing occasions', () => {
    render(<AgendaList days={days} occasionsAvailable={false} />)
    expect(screen.getByText('Nichts geplant')).toBeTruthy()
    expect(screen.getByText('Anlässe gerade nicht verfügbar')).toBeTruthy()
  })
})
