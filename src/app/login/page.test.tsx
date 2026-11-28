import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoginPage from './page'

const loginForm = vi.hoisted(() => vi.fn<(props: { nextPath: string | null }) => null>(() => null))
vi.mock('@/components/auth/login-form', () => ({ LoginForm: loginForm }))
vi.mock('@/components/auth/auth-scene', () => ({ AuthScene: ({ children }: { children: ReactNode }) => children }))

afterEach(cleanup)

async function nextPathFor(next: string | undefined) {
  render(await LoginPage({ searchParams: Promise.resolve({ next }) }))
  return loginForm.mock.lastCall?.[0].nextPath
}

describe('LoginPage', () => {
  it('passes a JARVIS return path to the form', async () => {
    expect(await nextPathFor('/jarvis')).toBe('/jarvis')
    expect(await nextPathFor('/jarvis/focus')).toBe('/jarvis/focus')
  })

  it('drops any other next path, so password sign-in falls back to the dashboard', async () => {
    expect(await nextPathFor('/settings')).toBeNull()
    expect(await nextPathFor('/jarvisx')).toBeNull()
    expect(await nextPathFor(undefined)).toBeNull()
  })

  it('drops an unsafe next path', async () => {
    expect(await nextPathFor('//evil.com/jarvis')).toBeNull()
    expect(await nextPathFor('/\\evil.com')).toBeNull()
  })
})
