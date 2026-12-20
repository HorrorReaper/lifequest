import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ theme: 'dark', reduce: false }))

vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: env.theme, setTheme: () => {} }),
}))
vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => env.reduce,
}))

import {
  CelebrationGlow,
  CelebrationOverlay,
  CelebrationParticles,
  CelebrationRing,
} from './celebration-overlay'

beforeEach(() => {
  env.theme = 'dark'
  env.reduce = false
})

afterEach(() => cleanup())

function renderOverlay() {
  return render(
    <CelebrationOverlay
      open
      onClose={() => {}}
      eyebrow="Level Up!"
      badge={7}
      title="Village"
      subtitle="Your city is growing!"
    />
  )
}

describe('CelebrationOverlay', () => {
  it('renders its eyebrow, badge, title, subtitle and the continue hint', () => {
    renderOverlay()
    const dialog = screen.getByRole('dialog', { name: 'Level Up!' })
    expect(dialog.textContent).toContain('7')
    expect(dialog.textContent).toContain('Village')
    expect(dialog.textContent).toContain('Your city is growing!')
    expect(dialog.textContent).toContain('Tap anywhere to continue')
  })

  it('shows the glow, the 16-particle burst and the ring pulse', () => {
    renderOverlay()
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
    expect(screen.getByTestId('celebration-ring-pulse')).toBeTruthy()
  })

  it('leaves out the glow, the burst and the pulse under reduced motion', () => {
    env.reduce = true
    renderOverlay()
    expect(screen.getByRole('dialog', { name: 'Level Up!' })).toBeTruthy()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.queryByTestId('celebration-ring-pulse')).toBeNull()
  })

  it('keeps a single pulse but no glow or burst in white mode', () => {
    env.theme = 'white'
    renderOverlay()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.getByTestId('celebration-ring-pulse')).toBeTruthy()
  })
})

describe('celebration pieces', () => {
  it('renders the ring badge and drops the pulse when asked', () => {
    render(<CelebrationRing badge="🌙" pulse={false} />)
    expect(screen.getByText('🌙')).toBeTruthy()
    expect(screen.queryByTestId('celebration-ring-pulse')).toBeNull()
  })

  it('renders the glow and burst on their own', () => {
    render(
      <div className="relative">
        <CelebrationGlow opacity={0.08} scale={1.6} />
        <CelebrationParticles />
      </div>
    )
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
  })

  it('renders nothing for glow and burst under reduced motion', () => {
    env.reduce = true
    const { container } = render(
      <>
        <CelebrationGlow />
        <CelebrationParticles />
      </>
    )
    expect(container.innerHTML).toBe('')
  })
})
