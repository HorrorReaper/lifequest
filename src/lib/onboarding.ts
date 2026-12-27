/**
 * The first-run flow at /onboarding: name, the avatar's look, age, what the
 * user wants help with and the habits that follow from it, reminders, and the first step
 * of the day. Pure helpers here; the screens are in
 * `src/components/onboarding/onboarding-flow.tsx`.
 */

/**
 * The steps in order. `detail` is shown once per chosen focus area and left out
 * without any; `reminders` is left out where push is unavailable.
 */
export const ONBOARDING_STEPS = [
  'welcome',
  'name',
  'look',
  'age',
  'focus',
  'detail',
  'habits',
  'reminders',
  'start',
  'done',
] as const
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

/**
 * The steps that ask something, for "2 / 7" in the header. The follow-up
 * questions count as part of `focus`: the total must not grow with each area
 * chosen.
 */
export function questionSteps(withReminders: boolean): OnboardingStep[] {
  return ONBOARDING_STEPS.filter(
    (step) =>
      step !== 'welcome' &&
      step !== 'detail' &&
      step !== 'done' &&
      (withReminders || step !== 'reminders')
  )
}

/**
 * The range an age is accepted in. The floor is the usual minimum age for an
 * account rather than anything this app enforces elsewhere.
 */
export const MIN_AGE = 13
export const MAX_AGE = 120

export function isValidAge(value: string): boolean {
  if (!/^\d{1,3}$/.test(value.trim())) return false
  const age = Number(value)
  return age >= MIN_AGE && age <= MAX_AGE
}

/**
 * The year someone was born, from the age they gave. Off by one for anyone
 * whose birthday has not passed yet this year, which is why
 * `profiles.birth_year` is documented as approximate.
 */
export function birthYearFromAge(age: number, today = new Date()): number {
  return today.getFullYear() - age
}

/** From this age on, the focus step says it is never too late instead. */
export const PRIME_AGE_LIMIT = 40

/**
 * What the avatar says on the focus step, once the age is known: encouragement
 * either way, never a remark on the age itself. Kept short, because the speech
 * bubble does not wrap.
 */
export function ageGreeting(age: number): string {
  return age < PRIME_AGE_LIMIT ? "You're in your prime!" : 'Never too late to start!'
}

/**
 * How far the trail scene has grown on a step (`DashboardHeroScene` stage):
 * bare at the start, green with the first answers, in bloom by the end.
 */
export function sceneStageFor(step: OnboardingStep): 0 | 1 | 2 {
  if (step === 'welcome' || step === 'name' || step === 'look') return 0
  if (step === 'age' || step === 'focus' || step === 'detail' || step === 'habits') return 1
  return 2
}

export interface OnboardingTemplate {
  id: string
  name: string
  description: string | null
  entry_type: string
  xp_reward: number
}

export type StartOption =
  | { kind: 'plan'; id: 'plan'; title: string; detail: string; href: string }
  | {
      kind: 'template'
      id: string
      title: string
      detail: string
      xpReward: number
      entryType: string
      href: string
    }

/** Where the daily plan option leads: the full ritual, mood first. */
export const PLAN_START_HREF = '/plan?step=ritual'

/**
 * The journals offered next to the daily plan, in this order. Only a few on
 * purpose: a new user should not have to compare every template on day one.
 * Matched by name, because these templates have no id that is the same in
 * every environment.
 */
export const START_TEMPLATE_NAMES = ['Morning Reflection', 'Evening Review', 'Free Write'] as const

/**
 * What the last step offers: the daily plan first, then the journals in
 * `START_TEMPLATE_NAMES`. One that is inactive or renamed is left out.
 */
export function startOptions(templates: readonly OnboardingTemplate[]): StartOption[] {
  const offered = START_TEMPLATE_NAMES.flatMap((name) => {
    const match = templates.find(
      (template) => template.name.trim().toLowerCase() === name.toLowerCase()
    )
    return match ? [match] : []
  })

  return [
    {
      kind: 'plan',
      id: 'plan',
      title: 'Plan today',
      detail: 'How you feel, what you are grateful for, and what matters most.',
      href: PLAN_START_HREF,
    },
    ...offered.map((template) => ({
      kind: 'template' as const,
      id: template.id,
      title: template.name,
      detail: template.description ?? '',
      xpReward: template.xp_reward,
      entryType: template.entry_type,
      href: `/journal/new/${encodeURIComponent(template.id)}?firstEntry=1`,
    })),
  ]
}

/** "08:00" from minutes after midnight, for the reminder times shown. */
export function clockFromMinutes(minutes: number): string {
  const safe = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}
