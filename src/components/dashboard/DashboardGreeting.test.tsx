import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultAvatarState } from '@/lib/avatar'

const theme = vi.hoisted(() => ({ current: 'dark' }))
const motionPreference = vi.hoisted(() => ({ reduce: false }))

vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => motionPreference.reduce,
}))

vi.mock('next/font/google', () => ({ Fraunces: () => ({ className: 'font-fraunces' }) }))
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: theme.current, setTheme: () => {} }),
}))

import {
  DashboardGreeting,
  greetingFor,
  HERO_PAUSE_KEY,
  STAGE_STEP_MS,
  WALK_SECONDS,
} from './DashboardGreeting'

const bare = getDefaultAvatarState().equippedItems

// This test environment has no working localStorage of its own.
const stored = new Map<string, string>()
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
  clear: () => stored.clear(),
}
beforeEach(() => {
  vi.stubGlobal('localStorage', storage)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  theme.current = 'dark'
  motionPreference.reduce = false
  stored.clear()
  vi.unstubAllGlobals()
})

describe('DashboardGreeting', () => {
  it('shows the walking hiker in the gear worn and a welcome by name, with no status chips', () => {
    render(<DashboardGreeting username="Patrick" equippedItems={{ ...bare, hat: 'trail-cap' }} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back, Patrick 👋')
    const hiker = document.querySelector('[data-slot="hero-walker"] [data-slot="trail-walker"]')
    expect(hiker?.getAttribute('data-testid')).toBe('avatar-figure')
    expect(hiker?.querySelector('[data-avatar-item="trail-cap"]')).toBeTruthy()
    expect(screen.queryByRole('img', { name: 'Your avatar' })).toBeNull()
    expect(screen.queryByRole('listitem')).toBeNull()
  })

  it('falls back to Adventurer without a username', () => {
    render(<DashboardGreeting username={null} equippedItems={bare} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Adventurer')
  })

  it('greets by the time of day in the profile timezone', () => {
    const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
    render(<DashboardGreeting username="Patrick" equippedItems={bare} nowMinutes={at('17:40')} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, Patrick 👋')

    expect(greetingFor(at('04:59'))).toBe('Good evening')
    expect(greetingFor(at('05:00'))).toBe('Good morning')
    expect(greetingFor(at('11:59'))).toBe('Good morning')
    expect(greetingFor(at('12:00'))).toBe('Good afternoon')
    expect(greetingFor(at('18:00'))).toBe('Good evening')
    expect(greetingFor(undefined)).toBe('Welcome back')
  })

  const scene = () => document.querySelector('[data-slot="hero-scene"]') as SVGElement

  it('grows the scene stage by stage while the avatar walks in, and says so in words', () => {
    vi.useFakeTimers()
    render(
      <DashboardGreeting
        username="Patrick"
        equippedItems={bare}
       
        progress={{ done: 5, total: 7, stage: 2 }}
      />
    )
    expect(scene().getAttribute('aria-hidden')).toBe('true')
    expect(document.querySelector('[data-slot="hero-walker"]')).toBeTruthy()
    expect(screen.getByText('Your day so far: 5 of 7 steps done.')).toBeTruthy()

    expect(scene().getAttribute('data-stage')).toBe('0')
    act(() => vi.advanceTimersByTime(STAGE_STEP_MS))
    expect(scene().getAttribute('data-stage')).toBe('1')
    act(() => vi.advanceTimersByTime(STAGE_STEP_MS))
    expect(scene().getAttribute('data-stage')).toBe('2')
    // And no further than the day has earned.
    act(() => vi.advanceTimersByTime(STAGE_STEP_MS * 5))
    expect(scene().getAttribute('data-stage')).toBe('2')
  })

  it('keeps walking until paused, and remembers the pause', () => {
    const { unmount } = render(<DashboardGreeting username="Patrick" equippedItems={bare} />)
    const hero = () => document.querySelector('[data-hero-paused]') as HTMLElement
    expect(hero().getAttribute('data-hero-paused')).toBe('false')
    expect(document.querySelector('.hero-walker .trail-walker')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Pause the scene' }))
    expect(hero().getAttribute('data-hero-paused')).toBe('true')
    expect(stored.get(HERO_PAUSE_KEY)).toBe('true')
    unmount()

    // Next visit: still paused, and the button offers to play.
    render(<DashboardGreeting username="Patrick" equippedItems={bare} />)
    expect(hero().getAttribute('data-hero-paused')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Play the scene' }))
    expect(hero().getAttribute('data-hero-paused')).toBe('false')
  })

  it('walks the hiker in over WALK_SECONDS', () => {
    render(<DashboardGreeting username="Patrick" equippedItems={bare} />)
    const walker = document.querySelector('.hero-walker') as HTMLElement
    expect(walker.style.getPropertyValue('--hero-walk-in')).toBe(`${WALK_SECONDS}s`)
    expect(walker.querySelectorAll('[data-limb]')).toHaveLength(4)
  })

  it('shows the finished scene at once for anyone who asked for less motion', () => {
    motionPreference.reduce = true
    render(
      <DashboardGreeting
        username="Patrick"
        equippedItems={bare}
       
        progress={{ done: 5, total: 7, stage: 2 }}
      />
    )
    expect(scene().getAttribute('data-stage')).toBe('2')
  })

  it('says nothing about progress on a day with nothing on it', () => {
    render(
      <DashboardGreeting
        username="Patrick"
        equippedItems={bare}
       
        progress={{ done: 0, total: 0, stage: 0 }}
      />
    )
    expect(screen.queryByText(/Your day so far/)).toBeNull()
  })

  it('says the greeting in a speech bubble, with the date above it', () => {
    render(<DashboardGreeting username="Patrick" equippedItems={bare} dateLabel="Saturday, December 5" />)
    const bubble = document.querySelector('[data-slot="hero-bubble"]') as HTMLElement
    expect(bubble.contains(screen.getByRole('heading', { level: 1 }))).toBe(true)
    expect(bubble.contains(screen.getByText('Saturday, December 5'))).toBe(false)
  })

  it('sits the hiker at a desk in the office during a Deep Work block', () => {
    render(
      <DashboardGreeting
        username="Patrick"
        equippedItems={{ ...bare, hat: 'trail-cap', backpack: 'day-pack', jacket: 'rain-jacket' }}
        nowMinutes={14 * 60 + 48}
        scene={{ kind: 'office', title: 'Pitch deck', until: '16:00' }}
      />
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, Patrick 👋')
    expect(screen.getByText('Deep work until 16:00: Pitch deck')).toBeTruthy()
    expect(document.querySelector('[data-slot="hero-office"]')).toBeTruthy()
    expect(document.querySelector('[data-slot="hero-scene"]')).toBeNull()

    // Not walking: no walk-in, no swinging limbs, but tapping arms at a desk.
    expect(document.querySelector('[data-slot="hero-walker"]')).toBeNull()
    expect(document.querySelector('.trail-walker')).toBeNull()
    const worker = document.querySelector('[data-slot="hero-worker"]') as HTMLElement
    expect(worker.classList.contains('hero-typing')).toBe(true)
    expect(worker.querySelector('[data-slot="hero-desk"]')).toBeTruthy()
    const figure = worker.querySelector('[data-testid="avatar-figure"]') as SVGElement
    expect(figure.getAttribute('data-pose')).toBe('working')
    expect(figure.querySelectorAll('[data-typing]')).toHaveLength(2)

    // Cap and pack come off indoors; the jacket stays on.
    const worn = [...figure.querySelectorAll('[data-avatar-item]')].map((node) =>
      node.getAttribute('data-avatar-item')
    )
    expect(new Set(worn)).toEqual(new Set(['rain-jacket']))
  })

  it('jogs the trail during an Exercise block, pack off, while the ground drifts twice as fast', () => {
    render(
      <DashboardGreeting
        username="Patrick"
        equippedItems={{ ...bare, hat: 'trail-cap', backpack: 'day-pack' }}
        scene={{ kind: 'exercise', title: 'Run', until: '18:30' }}
      />
    )
    expect(screen.getByText('Exercise until 18:30: Run')).toBeTruthy()
    expect(document.querySelector('[data-slot="hero-scene"]')?.getAttribute('data-pace')).toBe('2')
    const walker = document.querySelector('[data-slot="hero-walker"]') as HTMLElement
    expect(walker.querySelector('[data-slot="hero-jog-trail"]')).toBeTruthy()
    const figure = walker.querySelector('[data-testid="avatar-figure"]') as SVGElement
    expect(figure.classList.contains('trail-jogger')).toBe(true)
    expect(figure.getAttribute('data-pose')).toBe('jog')
    const worn = [...figure.querySelectorAll('[data-avatar-item]')].map((node) =>
      node.getAttribute('data-avatar-item')
    )
    expect(new Set(worn)).toEqual(new Set(['trail-cap']))
  })

  it('rests on a bench with a cup during a Break, the landscape standing still', () => {
    render(
      <DashboardGreeting
        username="Patrick"
        equippedItems={{ ...bare, hat: 'trail-cap', backpack: 'day-pack' }}
        scene={{ kind: 'break', title: 'Coffee', until: '15:30' }}
      />
    )
    expect(screen.getByText('Break until 15:30: Coffee')).toBeTruthy()
    const scene = document.querySelector('[data-slot="hero-scene"]') as SVGElement
    expect(scene.getAttribute('data-pace')).toBe('0')
    expect(scene.querySelector('.hero-scroll-near, .hero-scroll-far')).toBeNull()
    expect(document.querySelector('[data-slot="hero-walker"]')).toBeNull()
    const rester = document.querySelector('[data-slot="hero-rester"]') as HTMLElement
    expect(rester.querySelector('[data-slot="hero-bench"]')).toBeTruthy()
    const figure = rester.querySelector('[data-testid="avatar-figure"]') as SVGElement
    expect(figure.getAttribute('data-pose')).toBe('rest')
    expect(figure.querySelector('[data-avatar-cup] .avatar-steam')).toBeTruthy()
    expect(figure.querySelector('[data-avatar-item="day-pack"]')).toBeNull()
  })

  it('stays on the trail when the scene is the trail', () => {
    render(<DashboardGreeting username="Patrick" equippedItems={bare} scene={{ kind: 'trail' }} />)
    expect(document.querySelector('[data-slot="hero-scene"]')).toBeTruthy()
    expect(document.querySelector('[data-slot="hero-office"]')).toBeNull()
    expect(screen.queryByText(/until/)).toBeNull()
    expect(document.querySelector('[data-slot="hero-scene"]')?.getAttribute('data-pace')).toBe('1')
    expect(document.querySelector('.trail-jogger')).toBeNull()
  })

  it('uses the Trail heading style and punctuation under the Trail theme', () => {
    theme.current = 'trail'
    render(<DashboardGreeting username="Patrick" equippedItems={bare} nowMinutes={19 * 60} />)

    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toBe('Good evening, Patrick.')
    expect(heading.className).toContain('font-fraunces')
  })
})
