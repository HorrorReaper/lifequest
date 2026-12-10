import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AuthScene } from './auth-scene'
import { AuthLoadingOverlay } from './auth-loading-overlay'

afterEach(cleanup)

describe('AuthScene', () => {
  it('puts the form under the trail scene, with the hiker walking and greeting', () => {
    render(
      <AuthScene heading="Build your life like an adventure">
        <form aria-label="Sign in" />
      </AuthScene>
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Build your life like an adventure' })).toBeTruthy()
    expect(screen.getByRole('form', { name: 'Sign in' })).toBeTruthy()

    const scene = document.querySelector('[data-slot="onboarding-scene"]') as HTMLElement
    // The same bare morning as onboarding's welcome screen.
    expect(scene.querySelector('[data-slot="hero-scene"]')?.getAttribute('data-stage')).toBe('0')
    const hiker = scene.querySelector('[data-testid="avatar-figure"]') as SVGElement
    expect(hiker.classList.contains('trail-walker')).toBe(true)
    expect(hiker.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByText('Hey, nice to see you!')).toBeTruthy()
    // No city skyline any more.
    expect(document.querySelector('.login-building')).toBeNull()
  })

  it('lets a page choose what the hiker says', () => {
    render(
      <AuthScene heading="Set a new password." greeting="Let's get you back on the trail.">
        <p>form</p>
      </AuthScene>
    )
    expect(screen.getByText("Let's get you back on the trail.")).toBeTruthy()
  })
})

describe('AuthLoadingOverlay', () => {
  it('shows the walking hiker with the label, and no city tips', () => {
    render(<AuthLoadingOverlay label="Signing you in…" />)

    const status = screen.getByRole('status')
    expect(status.textContent).toContain('Signing you in…')
    expect(status.textContent).not.toMatch(/city|building/i)
    const hiker = document.querySelector('[data-slot="auth-loading-overlay"] [data-testid="avatar-figure"]')
    expect(hiker).toBeTruthy()
  })
})
