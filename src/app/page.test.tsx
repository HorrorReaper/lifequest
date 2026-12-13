import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { trackLandingCta, trackLandingPageview } from '@/lib/landing-tracker'
import TrailLandingPage from './page'

vi.mock('@/lib/landing-tracker', () => ({
  trackLandingCta: vi.fn(),
  trackLandingPageview: vi.fn(),
}))

vi.mock('next/font/google', () => ({
  Fraunces: () => ({ className: 'fraunces', variable: 'display' }),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function show(live = false) {
  vi.stubEnv('NEXT_PUBLIC_IS_MVP', String(live))
  render(<TrailLandingPage />)
}
function click(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function progress(xp: number, coins: number) {
  const bar = screen.getByRole('group', { name: 'Your progress' })
  expect(bar.textContent).toContain(`${xp} / 1400 XP`)
  expect(within(bar).getByLabelText(`${coins} coins`)).toBeTruthy()
}

describe('Marketing homepage', () => {
  it('pauses each example independently and starts the trail at the sample day’s actual stage', () => {
    show()
    const hero = screen.getByRole('region', { name: 'Good morning, Alex.' })
    expect(hero.querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('1')
    fireEvent.click(within(hero).getByRole('button', { name: 'Pause the scene' }))
    expect(hero.getAttribute('data-hero-paused')).toBe('true')
    expect(screen.getAllByRole('button', { name: 'Pause the scene' })).toHaveLength(4)
    click(/walk for 20 minutes/i)
    expect(hero.querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('2')
  })

  it('walks through the closing landscape and lets visitors pause it independently', () => {
    show()
    const closing = screen
      .getByRole('heading', { name: 'Start with one small habit.' })
      .closest('section')!
    const scene = closing.querySelector('[data-hero-paused]')!
    expect(scene.querySelector('[data-slot="trail-walker"]')).toBeTruthy()
    expect(scene.querySelector('[data-slot="hero-scene"]')?.getAttribute('data-pace')).toBe('1')
    fireEvent.click(within(closing).getByRole('button', { name: 'Pause the scene' }))
    expect(scene.getAttribute('data-hero-paused')).toBe('true')
    expect(screen.getAllByRole('button', { name: 'Pause the scene' })).toHaveLength(4)
    fireEvent.click(within(closing).getByRole('button', { name: 'Play the scene' }))
    expect(scene.getAttribute('data-hero-paused')).toBe('false')
  })

  it('keeps the walk inside the demo and never spends the same coins twice', () => {
    show()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Your life is a game. Time to start playing!',
    })
    expect(heading.querySelector('br')).toBeTruthy()
    expect(heading.nextElementSibling?.querySelector('br')).toBeTruthy()
    expect(heading.nextElementSibling?.textContent).toBe(
      'Your journal, habits, daily plan and tasks all in one place. Get rewarded for showing up and becoming the best version of yourself, one day at a time.',
    )
    expect(screen.queryByText(/^interactive demo$/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /reset/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /try the habit/i })).toBeNull()
    expect(screen.queryByText(/\bcity\b/i)).toBeNull()
    expect(document.body.textContent).not.toMatch(/freez|frozen|forgives/i)
    progress(1240, 12)
    click(/walk for 20 minutes/i)
    progress(1252, 15)
    click(/walk for 20 minutes/i)
    progress(1240, 12)
    click(/walk for 20 minutes/i)
    click(/equip · 15 coins/i)
    progress(1252, 0)
    expect(
      screen.getByRole('button', { name: /walk for 20 minutes/i }).hasAttribute('disabled'),
    ).toBe(true)
    expect(screen.getByText('Equipped')).toBeTruthy()
    expect(trackLandingPageview).toHaveBeenCalledTimes(1)
    expect(trackLandingCta).not.toHaveBeenCalled()
    const buttons = screen.getAllByRole('button', { name: 'Join the waitlist' })
    expect(buttons).toHaveLength(3)
    expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull()
    fireEvent.click(buttons[1])
    expect(trackLandingCta).toHaveBeenCalledWith('hero')
  })

  it.each([false, true])('equips the pack immediately with reduced motion set to %s', (reduced) => {
    show()
    click(/walk for 20 minutes/i)
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduced && query.includes('prefers-reduced-motion'),
    }))
    // jsdom does not implement Web Animations. Record only the two pack elements.
    const calls: SVGElement[] = []
    const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'animate')
    Object.defineProperty(SVGElement.prototype, 'animate', {
      configurable: true,
      value(this: SVGElement) {
        if (this.matches('[data-avatar-item-preview], [data-avatar-item]')) calls.push(this)
        return { cancel: vi.fn() }
      },
    })
    try {
      click(/equip · 15 coins/i)
      const hero = screen.getByRole('region', { name: 'Ready to go!' })
      const worn = hero.querySelector('[data-avatar-item="day-pack"]')
      expect(worn).toBeTruthy()
      progress(1252, 0)
      expect(calls).toHaveLength(reduced ? 0 : 2)
      if (!reduced) {
        expect(calls[0].getAttribute('data-avatar-item-preview')).toBe('day-pack')
        expect(calls[1]).toBe(worn)
      }
    } finally {
      if (original) Object.defineProperty(SVGElement.prototype, 'animate', original)
      else Reflect.deleteProperty(SVGElement.prototype, 'animate')
    }
  })

  it('runs the complete local Evening Review, preserves drafts and awards XP only once', async () => {
    const send = vi.fn()
    vi.stubGlobal('fetch', send)
    show()
    click(/^try a reflection$/i)
    const dialog = await screen.findByRole('dialog', { name: 'Evening Review' })
    const next = () => within(dialog).getByRole('button', { name: 'Next' })
    const answer = (value: string) =>
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value } })
    answer('   ')
    expect(next().hasAttribute('disabled')).toBe(true)
    answer('A quiet walk')
    fireEvent.click(next())
    click(/^skip$/i)
    answer('Going outside helps')
    click(/^mark answer$/i)
    const marker = await screen.findByRole('dialog', { name: 'Mark this answer' })
    fireEvent.click(within(marker).getByRole('button', { name: /Learning.*worth remembering/i }))
    fireEvent.click(within(marker).getByRole('button', { name: 'Save mark' }))
    click(/^back$/i)
    click(/^skip$/i)
    expect((within(dialog).getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Going outside helps',
    )
    fireEvent.click(next())
    expect(next().hasAttribute('disabled')).toBe(true)
    answer('Read a chapter')
    fireEvent.click(next())
    expect(next().hasAttribute('disabled')).toBe(true)
    click(/^4 of 5 stars$/)
    fireEvent.click(next())
    const slider = within(dialog).getByLabelText('Evening energy level')
    fireEvent.keyDown(slider, { key: 'End' })
    click(/^save review$/i)
    expect(within(dialog).getByText(/review complete · \+25 xp/i)).toBeTruthy()
    expect(within(dialog).getByText('4 / 5')).toBeTruthy()
    expect(within(dialog).getByText('10 / 10')).toBeTruthy()
    click(/^Done$/)
    progress(1265, 12)
    expect(screen.getByText('Learning · Evening Review').parentElement?.textContent).toContain(
      'Going outside helps',
    )
    click(/^read your reflection$/i)
    const summary = await screen.findByRole('dialog', { name: 'Evening Review' })
    expect(within(summary).getByText('Read a chapter')).toBeTruthy()
    expect(within(summary).queryByRole('textbox')).toBeNull()
    click(/^Done$/)
    progress(1265, 12)
    cleanup()
    show()
    progress(1240, 12)
    expect(screen.queryByText(/quiet walk/i)).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })

  it('shares the hero review with Write and Features and awards its XP only once', async () => {
    show()
    const hero = within(screen.getByRole('heading', { level: 1 }).closest('section')!)
    expect(hero.getByText(/1 of 3 steps done/i)).toBeTruthy()
    fireEvent.click(hero.getByRole('button', { name: /evening review.*25 xp/i }))
    const first = await screen.findByRole('dialog', { name: 'Evening Review' })
    fireEvent.change(within(first).getByRole('textbox'), { target: { value: 'My draft' } })
    click(/^close review$/i)
    click(/^try a reflection$/i)
    const review = await screen.findByRole('dialog', { name: 'Evening Review' })
    expect(within(review).getByDisplayValue('My draft')).toBeTruthy()
    fireEvent.click(within(review).getByRole('button', { name: 'Next' }))
    click(/^skip$/i)
    click(/^skip$/i)
    fireEvent.change(within(review).getByRole('textbox'), { target: { value: 'Go outside' } })
    fireEvent.click(within(review).getByRole('button', { name: 'Next' }))
    click(/^3 of 5 stars$/)
    fireEvent.click(within(review).getByRole('button', { name: 'Next' }))
    click(/^save review$/i)
    expect(within(review).getAllByText('Skipped')).toHaveLength(3)
    click(/^done$/i)
    expect(hero.getByText(/2 of 3 steps done/i)).toBeTruthy()
    progress(1265, 12)
    fireEvent.click(hero.getByRole('button', { name: /evening review.*saved/i }))
    const summary = await screen.findByRole('dialog', { name: 'Evening Review' })
    expect(within(summary).getByText('My draft')).toBeTruthy()
    click(/^done$/i)
    click(/^read evening review$/i)
    expect(await screen.findByText('Go outside')).toBeTruthy()
    click(/^done$/i)
    progress(1265, 12)
  })

  it('links all six features, shows the three steps and keeps the daily answer separate', async () => {
    show()
    expect(screen.getByRole('link', { name: 'Features' }).getAttribute('href')).toBe('#features')
    expect(document.querySelectorAll('#features article')).toHaveLength(6)
    const how = within(document.getElementById('how')!)
    expect(how.getAllByRole('heading', { level: 3 }).map((node) => node.textContent)).toEqual([
      'Write',
      'Complete',
      'Level up',
    ])
    expect(how.getByRole('button', { name: 'Try a reflection' })).toBeTruthy()
    expect(how.getByRole('link', { name: 'Next to Complete' }).getAttribute('href')).toBe(
      '#how-complete',
    )
    expect(how.getByRole('link', { name: 'Next to Level up' }).getAttribute('href')).toBe(
      '#how-level-up',
    )
    expect(how.getByText('160 XP to level 7')).toBeTruthy()
    click(/send the project update/i)
    progress(1245, 12)
    expect(how.getByText('155 XP to level 7')).toBeTruthy()
    expect(how.getByRole('link', { name: 'View my hiker' }).getAttribute('href')).toBe('#start')
    click(/^17:00$/)
    expect(screen.getByText('17:00 – 17:20')).toBeTruthy()
    expect(screen.getAllByText('17:00')).toHaveLength(2)
    click(/^write about it$/i)
    const daily = await screen.findByRole('dialog', { name: 'Daily reflection' })
    fireEvent.change(within(daily).getByRole('textbox'), { target: { value: 'My daily answer' } })
    click(/save answer/i)
    progress(1255, 12)
    click(/^try evening review$/i)
    const review = await screen.findByRole('dialog', { name: 'Evening Review' })
    expect((within(review).getByRole('textbox') as HTMLTextAreaElement).value).toBe('')
  })
  it('uses the waitlist route with separate attribution and no demo data', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', send)
    show()
    fireEvent.click(screen.getAllByRole('button', { name: 'Join the waitlist' })[0])
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Trail@Example.com' },
    })
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Join the waitlist' }))
    expect(await screen.findByText('You’re on the list!')).toBeTruthy()
    expect(trackLandingCta).toHaveBeenCalledExactlyOnceWith('nav')
    expect(send).toHaveBeenCalledTimes(1)
    const [url, options] = send.mock.calls[0]
    expect(url).toBe('/api/waitlist')
    expect(JSON.parse(options.body)).toEqual({
      email: 'trail@example.com',
      source: 'nav',
      early_access: true,
      newsletter: false,
      interested_pro: false,
      name: null,
      hp: '',
    })
    click(/^Done$/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Join the waitlist' })[0])
    const reopened = await screen.findByRole('dialog')
    expect(within(reopened).getByRole<HTMLInputElement>('textbox').value).toBe('')
    expect(within(reopened).getByRole<HTMLInputElement>('checkbox').checked).toBe(false)
  })
  it('links directly to signup in launch mode and offers login separately', () => {
    show(true)
    expect(screen.queryByText('Join the waitlist')).toBeNull()
    expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login')
    click(/walk for 20 minutes/i)
    click(/equip · 15 coins/i)
    const links = screen.getAllByRole('link', { name: 'Start for free' })
    expect(links).toHaveLength(3)
    links[2].addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(links[2])
    expect(trackLandingCta).toHaveBeenCalledExactlyOnceWith('closing')
    for (const link of links) expect(link.getAttribute('href')).toBe('/login?mode=signup')
  })
})
