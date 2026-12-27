import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OnboardingFlow } from '@/components/onboarding/onboarding-flow'
import { getDefaultAvatarState } from '@/lib/avatar'
import { DuplicateHabitError } from '@/lib/habits'

const push = vi.fn()
const fetchCityState = vi.fn()
const upsert = vi.fn()
const createHabit = vi.fn()
const saveFocusAnswers = vi.fn()
const saveAvatarLook = vi.fn()
const enablePush = vi.fn()
const pushSupport = vi.fn()
const vapidPublicKey = vi.fn()

// AnimatePresence mode="wait" holds the next step back until the exit
// animation finishes, which never happens in jsdom. The flow's behaviour is
// what is under test here, not its transitions.
vi.mock('framer-motion', () => {
  const passthrough = ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => <div className={className}>{children}</div>
  return {
    motion: new Proxy({} as Record<string, unknown>, { get: () => passthrough }),
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  }
})

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ client: true }) }))
vi.mock('@/lib/city/city', () => ({
  fetchCityState: (...a: unknown[]) => fetchCityState(...a),
}))
vi.mock('@/lib/habits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/habits')>()),
  createHabit: (...a: unknown[]) => createHabit(...a),
}))
vi.mock('@/lib/avatar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/avatar')>()),
  saveAvatarLook: (...a: unknown[]) => saveAvatarLook(...a),
}))
vi.mock('@/lib/personalization', () => ({
  saveFocusAnswers: (...a: unknown[]) => saveFocusAnswers(...a),
}))
vi.mock('@/lib/push-client', () => ({
  enablePush: (...a: unknown[]) => enablePush(...a),
  pushSupport: () => pushSupport(),
  vapidPublicKey: () => vapidPublicKey(),
}))
vi.mock('@/lib/supabase/helpers', () => ({
  supabaseFrom: () => ({ upsert: (...a: unknown[]) => upsert(...a) }),
}))

const templates = [
  { id: 'morning', name: 'Morning Reflection', description: 'Start your day with gratitude.', entry_type: 'morning', xp_reward: 25 },
  { id: 'quick', name: 'Quick Insight', description: 'One thought.', entry_type: 'custom', xp_reward: 10 },
  { id: 'free', name: 'Free Write', description: 'Just write.', entry_type: 'free_write', xp_reward: 10 },
]

const props = {
  userId: 'user-1',
  currentName: 'Patrick',
  equippedItems: getDefaultAvatarState().equippedItems,
  templates,
  reminderTimes: { daily_plan: '08:00', evening_review: '20:00' },
}

beforeEach(() => {
  push.mockReset()
  fetchCityState.mockReset().mockResolvedValue({})
  createHabit.mockReset().mockResolvedValue({ id: 'habit-1' })
  saveFocusAnswers.mockReset().mockResolvedValue(undefined)
  saveAvatarLook.mockReset().mockResolvedValue({})
  enablePush.mockReset().mockResolvedValue({ ok: true })
  pushSupport.mockReset().mockReturnValue('supported')
  vapidPublicKey.mockReset().mockReturnValue('public-key')
  upsert.mockReset().mockReturnValue({
    select: () => Promise.resolve({ data: [{ id: 'user-1' }], error: null }),
  })
})

afterEach(cleanup)

const primary = () =>
  screen.getByRole('button', { name: /start the adventure|continue|^skip$|open the planner|start writing/i })

const heading = () => screen.getByRole('heading', { level: 1 }).textContent

/** Lets the mount-time push check settle, as a browser does before any tap. */
async function settle() {
  await act(async () => {})
}

/** Name, age, two focus areas with their questions, and one of the three suggested habits turned off. */
async function answerUpToHabits() {
  await settle()
  fireEvent.click(primary())
  fireEvent.click(primary())
  fireEvent.click(primary())
  fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '30' } })
  fireEvent.click(primary())
  fireEvent.click(screen.getByRole('button', { name: 'Keep a routine' }))
  fireEvent.click(screen.getByRole('button', { name: 'Become more fit' }))
  fireEvent.click(primary())
  fireEvent.click(screen.getByRole('button', { name: 'At bedtime' }))
  fireEvent.click(primary())
  fireEvent.click(screen.getByRole('button', { name: 'Not enough time' }))
  fireEvent.click(primary())
  fireEvent.click(screen.getByRole('button', { name: 'Go to bed at the same time' }))
  fireEvent.click(primary())
}

describe('OnboardingFlow', () => {
  it('opens on the adventure, then asks the name with the known one filled in', async () => {
    render(<OnboardingFlow {...props} />)
    await settle()
    expect(heading()).toBe('Build your life like an adventure.')
    expect(screen.getByText('Hey, nice to meet you!')).toBeTruthy()
    // The smiling traveller, not the dashboard's avatar, walks the trail.
    expect(document.querySelector('[data-slot="trail-walker"]')).toBeTruthy()
    expect(screen.queryByRole('img', { name: 'Your avatar' })).toBeNull()
    expect(
      screen.getByText("Let's start with a few simple questions to make your adventure more exciting!")
    ).toBeTruthy()

    fireEvent.click(primary())
    expect(heading()).toBe('What is your name?')
    expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('Patrick')
    expect(screen.getByText('Step 1 of 7')).toBeTruthy()
  })

  it('has the avatar greet the user by first name once there is one', () => {
    render(<OnboardingFlow {...props} currentName="" />)
    fireEvent.click(primary())
    expect(screen.queryByText(/^Hey /)).toBeNull()

    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Alex Morgan' } })
    expect(screen.getByText('Hey Alex!')).toBeTruthy()
  })

  it('asks for a name and an age in range before moving on', () => {
    render(<OnboardingFlow {...props} currentName="" />)
    fireEvent.click(primary())
    fireEvent.click(primary())
    expect(screen.getByRole('alert').textContent).toBe('Add the name we should greet you with.')

    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Alex' } })
    fireEvent.click(primary())
    expect(heading()).toBe('Choose your look')
    fireEvent.click(primary())
    expect(heading()).toBe('How old are you?')

    fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '12' } })
    fireEvent.click(primary())
    expect(screen.getByRole('alert').textContent).toBe('Enter an age between 13 and 120.')
    fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '30' } })
    fireEvent.click(primary())

    expect(heading()).toBe('What do you want help with?')
    expect(screen.getByText("You're in your prime!")).toBeTruthy()
    expect(screen.queryByText('Hey Alex!')).toBeNull()
  })

  it('asks one more question per chosen area and suggests habits for the answers', async () => {
    render(<OnboardingFlow {...props} />)
    await settle()
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '30' } })
    fireEvent.click(primary())

    for (const name of ['Manage stress and anxiety', 'Boost focus and productivity', 'Keep a routine']) {
      fireEvent.click(screen.getByRole('button', { name }))
    }
    expect(screen.getByText('Step 4 of 7')).toBeTruthy()
    fireEvent.click(primary())

    // The questions belong to the same step, so the count stays.
    expect(heading()).toBe('What weighs on you the most?')
    expect(screen.getByText('Step 4 of 7')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Work or school' }))
    fireEvent.click(screen.getByRole('button', { name: 'Racing thoughts at night' }))
    fireEvent.click(primary())
    expect(heading()).toBe('What gets in your way?')
    // Each one can be skipped, and gone back to with its answers kept.
    expect(primary().textContent).toBe('Skip')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(heading()).toBe('What weighs on you the most?')
    expect(screen.getByRole('button', { name: 'Work or school' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(primary())
    fireEvent.click(primary())
    expect(heading()).toBe('Where does your routine fall apart?')
    fireEvent.click(screen.getByRole('button', { name: 'In the evening' }))
    fireEvent.click(primary())

    expect(heading()).toBe('Start small')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(heading()).toBe('Where does your routine fall apart?')
    fireEvent.click(primary())
    const names = screen.getByRole('group', { name: 'Suggested habits' }).querySelectorAll('button')
    expect([...names].map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'true'])
    expect(screen.getByRole('button', { name: 'Take a 5-minute break without screens' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Plan tomorrow in the evening' })).toBeTruthy()
  })

  it('takes every area, offers a habit for each and switches on the first three', async () => {
    pushSupport.mockReturnValue('unsupported')
    render(<OnboardingFlow {...props} />)
    await settle()
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '30' } })
    fireEvent.click(primary())
    const areas = screen.getByRole('group', { name: 'Focus areas' }).querySelectorAll('button')
    for (const area of areas) fireEvent.click(area)
    for (let taps = 0; taps <= areas.length; taps += 1) fireEvent.click(primary())

    expect(heading()).toBe('Start small')
    const habits = [...screen.getByRole('group', { name: 'Suggested habits' }).querySelectorAll('button')]
    const on = () => habits.map((habit) => habit.getAttribute('aria-pressed') === 'true')
    expect(on()).toEqual(habits.map((_, index) => index < 3))
    expect(habits).toHaveLength(areas.length)

    // Swap the first for the last.
    fireEvent.click(habits[0])
    fireEvent.click(habits[habits.length - 1])
    fireEvent.click(primary())
    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))
    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(createHabit.mock.calls.map((call) => call[2].name)).toEqual(
      [habits[1], habits[2], habits[habits.length - 1]].map((habit) => habit.querySelector('.font-semibold')?.textContent)
    )
    expect(saveFocusAnswers.mock.calls[0][2]).toHaveLength(areas.length)
  })

  it('shows the chosen look on the avatar at once and saves it with the gear kept', async () => {
    const equippedItems = { ...props.equippedItems, hat: 'sun-hat' }
    pushSupport.mockReturnValue('unsupported')
    render(<OnboardingFlow {...props} equippedItems={equippedItems} />)
    await settle()
    // The starter cap hides the hair until the look is asked for.
    expect(document.querySelector('[data-slot="onboarding-scene"] [data-avatar-item="trail-cap"]')).toBeTruthy()
    fireEvent.click(primary())
    fireEvent.click(primary())

    const scene = document.querySelector('[data-slot="onboarding-scene"]') as HTMLElement
    expect(scene.querySelector('[data-avatar-item="trail-cap"]')).toBeNull()
    expect(scene.querySelector('[data-pose="greet"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    fireEvent.click(screen.getByRole('button', { name: 'Afro' }))
    fireEvent.click(screen.getByRole('button', { name: 'Black' }))
    expect(scene.querySelector('[data-avatar-hair="afro"]')).toBeTruthy()

    fireEvent.click(primary())
    fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '30' } })
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.click(primary())
    saveAvatarLook.mockRejectedValueOnce(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))

    // A look that cannot be saved does not hold up the first day.
    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(saveAvatarLook).toHaveBeenCalledWith(
      { client: true },
      'user-1',
      { skin: 'dark', hair: 'afro', hairColor: 'black' },
      equippedItems
    )
  })

  it('lets both new questions be skipped and then saves neither', async () => {
    pushSupport.mockReturnValue('unsupported')
    render(<OnboardingFlow {...props} />)
    await settle()
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.click(primary())
    fireEvent.change(screen.getByLabelText('Your age'), { target: { value: '30' } })
    fireEvent.click(primary())
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    for (const button of screen.getByRole('group', { name: 'Suggested habits' }).querySelectorAll('button')) {
      fireEvent.click(button)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Continue without habits' }))
    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))

    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(createHabit).not.toHaveBeenCalled()
    expect(saveFocusAnswers).not.toHaveBeenCalled()
    expect(saveAvatarLook).not.toHaveBeenCalled()
  })

  it('subscribes the reminders left on, from the tap on Continue', async () => {
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()

    expect(heading()).toBe('Should we remind you?')
    expect(screen.getByText('Sounds awesome!')).toBeTruthy()
    expect(screen.getByText('08:00')).toBeTruthy()
    expect(screen.getByText('20:00')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'Evening review' }))
    fireEvent.click(primary())

    await waitFor(() => expect(heading()).toBe('How do you want to start today?'))
    expect(enablePush).toHaveBeenCalledTimes(1)
    expect(enablePush).toHaveBeenCalledWith('daily_plan')
  })

  it('skips the reminders where this browser cannot get push', async () => {
    pushSupport.mockReturnValue('ios-needs-install')
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()

    expect(heading()).toBe('How do you want to start today?')
    expect(screen.getByText('Everything set up, what do we want to start with?')).toBeTruthy()
    expect(enablePush).not.toHaveBeenCalled()
  })

  it('offers the daily plan and a few journals, and one tap saves and shows day one', async () => {
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()
    fireEvent.click(primary())
    await waitFor(() => expect(heading()).toBe('How do you want to start today?'))

    expect(screen.getByRole('button', { name: /Plan today/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Morning Reflection.*\+25 XP/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Quick Insight/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /continue/i })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Free Write/ }))

    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(screen.getByText('Finishing your Free Write counts as day one.')).toBeTruthy()
    expect(createHabit.mock.calls.map((call) => [call[2].name, call[2].sortOrder])).toEqual([
      ['Phone away 30 minutes before bed', 0],
      ['10-minute walk', 1],
    ])
    expect(saveFocusAnswers).toHaveBeenCalledWith({ client: true }, 'user-1', [
      { area: 'routine', options: ['bedtime'] },
      { area: 'movement', options: ['time'] },
    ])
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'user-1',
        username: 'Patrick',
        birth_year: new Date().getFullYear() - 30,
        onboarding_complete: true,
      }),
      { onConflict: 'id' }
    )

    fireEvent.click(screen.getByRole('button', { name: /Start writing/ }))
    expect(push).toHaveBeenCalledWith('/journal/new/free?firstEntry=1')
  })

  it('leads the daily plan into the planner ritual', async () => {
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()
    fireEvent.click(primary())
    await waitFor(() => expect(heading()).toBe('How do you want to start today?'))
    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))

    await waitFor(() => expect(screen.getByText('Saving today’s plan counts as day one.')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: /Open the planner/ }))
    expect(push).toHaveBeenCalledWith('/plan?step=ritual')
  })

  it('stays put when saving fails and does not save the habits twice on retry', async () => {
    upsert.mockReturnValueOnce({
      select: () => Promise.resolve({ data: null, error: { message: 'offline' } }),
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()
    fireEvent.click(primary())
    await waitFor(() => expect(heading()).toBe('How do you want to start today?'))

    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not saved/)
    expect(heading()).toBe('How do you want to start today?')

    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))
    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(createHabit).toHaveBeenCalledTimes(2)
    expect(upsert).toHaveBeenCalledTimes(2)
  })

  it('goes on when a habit exists already or the focus areas cannot be saved', async () => {
    createHabit.mockRejectedValueOnce(new DuplicateHabitError())
    saveFocusAnswers.mockRejectedValue(new Error('no such table'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()
    fireEvent.click(primary())
    await waitFor(() => expect(heading()).toBe('How do you want to start today?'))
    fireEvent.click(screen.getByRole('button', { name: /Plan today/ }))

    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(createHabit).toHaveBeenCalledTimes(2)
  })

  it('saves once when an option is tapped twice quickly', async () => {
    let resolve: (value: unknown) => void = () => undefined
    createHabit.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    render(<OnboardingFlow {...props} />)
    await answerUpToHabits()
    fireEvent.click(primary())
    await waitFor(() => expect(heading()).toBe('How do you want to start today?'))

    const option = screen.getByRole('button', { name: /Free Write/ })
    fireEvent.click(option)
    fireEvent.click(option)
    resolve({ id: 'habit-1' })

    await waitFor(() => expect(heading()).toBe('Patrick, your streak starts today.'))
    expect(createHabit).toHaveBeenCalledTimes(2)
  })
})
