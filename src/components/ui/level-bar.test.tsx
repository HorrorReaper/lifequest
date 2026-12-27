import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LevelBar } from './level-bar'

afterEach(cleanup)

describe('LevelBar', () => {
  it('fills to the progress and names the next level', () => {
    render(<LevelBar level={16} pct={37} />)
    const bar = screen.getByRole('progressbar', { name: 'XP progress to level 17' })
    expect(bar.getAttribute('aria-valuenow')).toBe('37')
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('37%')
  })

  it('stays between empty and full', () => {
    const { rerender } = render(<LevelBar level={1} pct={-50} />)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
    rerender(<LevelBar level={1} pct={140} />)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100')
  })
})
