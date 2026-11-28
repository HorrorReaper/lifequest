import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NightMode } from './NightMode'

const AT_21 = Date.parse('2026-11-28T21:00:00.000Z')

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderAt(ms: number) {
  vi.setSystemTime(ms)
  return render(<NightMode timezone="UTC" serverNow={ms} />)
}

describe('NightMode', () => {
  it('covers the kiosk with a dimmed clock at night', () => {
    renderAt(AT_21)
    const overlay = screen.getByRole('button', { name: 'JARVIS aufwecken' })
    expect(overlay).toBeTruthy()
    expect(screen.getByText('21:00')).toBeTruthy()
  })

  it('stays out of the way during the day', () => {
    renderAt(Date.parse('2026-11-28T12:00:00.000Z'))
    expect(screen.queryByRole('button', { name: 'JARVIS aufwecken' })).toBeNull()
  })

  it('wakes on a tap for two minutes, then returns', () => {
    renderAt(AT_21)
    fireEvent.click(screen.getByRole('button', { name: 'JARVIS aufwecken' }))
    expect(screen.queryByRole('button', { name: 'JARVIS aufwecken' })).toBeNull()
    act(() => {
      vi.advanceTimersByTime(119_000)
    })
    expect(screen.queryByRole('button', { name: 'JARVIS aufwecken' })).toBeNull()
    act(() => {
      vi.advanceTimersByTime(2_000)
    })
    expect(screen.getByRole('button', { name: 'JARVIS aufwecken' })).toBeTruthy()
  })

  it('switches on at 20:00', () => {
    renderAt(Date.parse('2026-11-28T19:59:30.000Z'))
    expect(screen.queryByRole('button', { name: 'JARVIS aufwecken' })).toBeNull()
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByText('20:00')).toBeTruthy()
  })
})
