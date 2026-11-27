import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Clock } from './Clock'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2026-11-27T09:14:30.000Z')) // 10:14:30 in Berlin
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Clock', () => {
  it('shows local time, German date and greeting', () => {
    render(<Clock timezone="Europe/Berlin" displayName="Patrick" serverNow={Date.now()} />)
    expect(screen.getByText('10:14')).toBeTruthy()
    expect(screen.getByText('Freitag, 27. November 2026')).toBeTruthy()
    expect(screen.getByText('Guten Morgen, Patrick')).toBeTruthy()
  })

  it('updates exactly on the next minute', () => {
    render(<Clock timezone="Europe/Berlin" displayName={null} serverNow={Date.now()} />)
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByText('10:15')).toBeTruthy()
    expect(screen.getByText('Guten Morgen')).toBeTruthy()
  })
})
