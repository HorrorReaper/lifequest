import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DailyPlanPrompt } from './DailyPlanPrompt'
import { installLocalStorageStub } from '../../../test/local-storage-stub'

const TODAY = '2026-08-02'
const copy = { title: 'Welcome back, Alex 👋', description: 'Set your Top Three.', ctaLabel: 'Start briefing' }

beforeEach(() => {
  installLocalStorageStub()
})

afterEach(() => {
  cleanup()
})

describe('DailyPlanPrompt', () => {
  it('opens when the plan is not committed and has not been dismissed today', () => {
    render(<DailyPlanPrompt today={TODAY} planCommitted={false} copy={copy} />)

    expect(screen.getByText('Welcome back, Alex 👋')).toBeTruthy()
    expect(screen.getByText('Set your Top Three.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Start briefing' }).getAttribute('href')).toBe('/plan')
  })

  it('has the hiker face you at sunrise, both arms up, and say the title in a speech bubble, in the gear worn', () => {
    render(
      <DailyPlanPrompt
        today={TODAY}
        planCommitted={false}
        copy={copy}
        equippedItems={{ hat: 'sun-hat', jacket: null, backpack: 'day-pack', boots: null }}
      />
    )
    const scene = document.querySelector('[data-slot="ritual-greeting"]') as HTMLElement
    expect(scene.getAttribute('data-time')).toBe('morning')
    const title = screen.getByText('Welcome back, Alex 👋')
    expect(scene.querySelector('[data-slot="speech-bubble"]')?.contains(title)).toBe(true)
    const figure = scene.querySelector('[data-testid="avatar-figure"]') as SVGElement
    expect(figure.getAttribute('data-pose')).toBe('greet')
    expect(figure.getAttribute('aria-hidden')).toBe('true')
    const worn = [...figure.querySelectorAll('[data-avatar-item]')].map((node) => node.getAttribute('data-avatar-item'))
    expect(new Set(worn)).toEqual(new Set(['sun-hat', 'day-pack']))
    // "Not now" closes it; there is no corner X over the scene.
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  })

  it('stays closed once the plan is already committed', () => {
    render(<DailyPlanPrompt today={TODAY} planCommitted copy={copy} />)

    expect(screen.queryByText('Welcome back, Alex 👋')).toBeNull()
  })

  it('closes and remembers the dismissal for the rest of the day when the user picks "Not now"', () => {
    const { unmount } = render(<DailyPlanPrompt today={TODAY} planCommitted={false} copy={copy} />)

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText('Welcome back, Alex 👋')).toBeNull()
    expect(window.localStorage.getItem(`lifequest-ritual-daily_plan-dismissed-${TODAY}`)).toBe('1')

    // Simulate a fresh page load later the same day: still dismissed.
    unmount()
    render(<DailyPlanPrompt today={TODAY} planCommitted={false} copy={copy} />)
    expect(screen.queryByText('Welcome back, Alex 👋')).toBeNull()
  })

  it('reopens on a new day even if yesterday was dismissed', () => {
    window.localStorage.setItem('lifequest-ritual-daily_plan-dismissed-2026-08-01', '1')

    render(<DailyPlanPrompt today={TODAY} planCommitted={false} copy={copy} />)

    expect(screen.getByText('Welcome back, Alex 👋')).toBeTruthy()
  })

  it('stays closed while a weekly prompt it yields to is still unanswered', () => {
    render(
      <DailyPlanPrompt today={TODAY} planCommitted={false} copy={copy} heldBackBy="lifequest-ritual-weekly_plan-dismissed-2026-07-27" />
    )

    expect(screen.queryByText('Welcome back, Alex 👋')).toBeNull()
  })

  it('opens once the weekly prompt it yields to has been dismissed', () => {
    window.localStorage.setItem('lifequest-ritual-weekly_plan-dismissed-2026-07-27', '1')

    render(
      <DailyPlanPrompt today={TODAY} planCommitted={false} copy={copy} heldBackBy="lifequest-ritual-weekly_plan-dismissed-2026-07-27" />
    )

    expect(screen.getByText('Welcome back, Alex 👋')).toBeTruthy()
  })
})

describe('DailyPlanPrompt preview', () => {
  it('opens regardless of state when a preview close handler is given', () => {
    window.localStorage.setItem(`lifequest-ritual-daily_plan-dismissed-${TODAY}`, '1')

    render(
      <DailyPlanPrompt today={TODAY} planCommitted copy={copy} onPreviewClose={() => {}} />
    )

    expect(screen.getByText('Welcome back, Alex 👋')).toBeTruthy()
  })

  it('closes through the handler without remembering a dismissal', () => {
    const onPreviewClose = vi.fn()

    render(
      <DailyPlanPrompt
        today={TODAY}
        planCommitted={false}
        copy={copy}
        onPreviewClose={onPreviewClose}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))

    expect(onPreviewClose).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem(`lifequest-ritual-daily_plan-dismissed-${TODAY}`)).toBeNull()
  })

  it('does not follow the call to action out of the preview', () => {
    const onPreviewClose = vi.fn()

    render(
      <DailyPlanPrompt
        today={TODAY}
        planCommitted={false}
        copy={copy}
        onPreviewClose={onPreviewClose}
      />
    )

    const click = fireEvent.click(screen.getByRole('link', { name: 'Start briefing' }))

    expect(click).toBe(false) // preventDefault() was called
    expect(onPreviewClose).toHaveBeenCalledTimes(1)
  })
})
