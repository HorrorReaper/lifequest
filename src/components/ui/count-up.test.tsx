import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ reduce: false }))

vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => env.reduce,
}))

import { CountUp } from './count-up'

const xp = (n: number) => `+${n} XP`

beforeEach(() => {
  env.reduce = false
})

afterEach(() => cleanup())

function parts(container: HTMLElement) {
  return {
    visible: container.querySelector('[aria-hidden="true"]')?.textContent,
    spoken: container.querySelector('.sr-only')?.textContent,
  }
}

describe('CountUp', () => {
  it('starts at 0 and gives screen readers the final value from the start', () => {
    const { container } = render(<CountUp to={25} format={xp} delay={10} />)
    expect(parts(container)).toEqual({ visible: '+0 XP', spoken: '+25 XP' })
  })

  it('counts up to the final value', async () => {
    const { container } = render(<CountUp to={25} format={xp} duration={0.05} />)
    await waitFor(() => expect(parts(container).visible).toBe('+25 XP'), { timeout: 2000 })
  })

  it('shows the final value straight away under reduced motion', () => {
    env.reduce = true
    const { container } = render(<CountUp to={25} format={xp} />)
    expect(parts(container)).toEqual({ visible: '+25 XP', spoken: '+25 XP' })
  })

  it('renders plain numbers without a format', () => {
    env.reduce = true
    const { container } = render(<CountUp to={7} />)
    expect(parts(container).visible).toBe('7')
  })
})
