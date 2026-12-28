import { normalizeHabitName } from '@/lib/habits'
import type { SkillCategory } from '@/lib/skill-categories'

/**
 * What users say they want help with, one follow-up question per area, and the
 * small habits each answer leads to. Asked in onboarding, changed in Settings,
 * stored in `user_personalization` (src/lib/personalization.ts). Anything in
 * the app that adapts to the user starts from these ids.
 *
 * The area and option ids are stored, so never reuse one for something else. A
 * removed one is simply dropped when an old answer is read.
 */
export type FocusAreaId =
  | 'stress'
  | 'mindful'
  | 'people'
  | 'routine'
  | 'confidence'
  | 'focus'
  | 'movement'
  | 'ambitions'

/** A habit ready to be created; `color` is a value of `HABIT_COLORS`. */
export interface HabitSuggestion {
  id: string
  name: string
  emoji: string
  color: string
  skillCategory: SkillCategory
}

/** One answer to an area's follow-up question, and the habits that fit it. */
export interface FocusOption {
  id: string
  label: string
  emoji: string
  habits: readonly HabitSuggestion[]
}

export interface FocusArea {
  id: FocusAreaId
  label: string
  emoji: string
  question: string
  options: readonly FocusOption[]
}

/** A chosen area with the answers to its follow-up question, if there are any. */
export interface FocusAnswer {
  area: FocusAreaId
  options: string[]
}

/** How many habits are suggested at least, and switched on in onboarding. */
export const FIRST_HABITS = 3

export const FOCUS_AREAS: readonly FocusArea[] = [
  {
    id: 'stress',
    label: 'Manage stress and anxiety',
    emoji: '🍃',
    question: 'What weighs on you the most?',
    options: [
      {
        id: 'work',
        label: 'Work or school',
        emoji: '🏫',
        habits: [
          { id: 'screen-free-break', name: 'Take a 5-minute break without screens', emoji: '☕', color: 'green', skillCategory: 'mental_health' },
          { id: 'note-for-tomorrow', name: 'Write down where to pick up tomorrow', emoji: '📌', color: 'green', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'too-much',
        label: 'Too much on my plate',
        emoji: '🤹',
        habits: [
          { id: 'slow-breaths', name: 'Take 10 slow breaths', emoji: '🍃', color: 'green', skillCategory: 'mental_health' },
          { id: 'drop-one-thing', name: 'Cross one thing off my list', emoji: '✂️', color: 'green', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'night',
        label: 'Racing thoughts at night',
        emoji: '🌙',
        habits: [
          { id: 'mind-on-paper', name: 'Write down what is on my mind', emoji: '📝', color: 'green', skillCategory: 'mental_health' },
          { id: 'stretch-before-bed', name: 'Stretch for 5 minutes before bed', emoji: '🛌', color: 'green', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'people',
        label: 'Being around people',
        emoji: '👥',
        habits: [
          { id: 'breaths-before-people', name: 'Take 5 slow breaths before I meet people', emoji: '🌬️', color: 'green', skillCategory: 'mental_health' },
          { id: 'time-alone', name: '10 quiet minutes just for me', emoji: '🫖', color: 'green', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'changes',
        label: 'Big changes in my life',
        emoji: '🎢',
        habits: [
          { id: 'time-outside', name: '15 minutes outside', emoji: '🌳', color: 'green', skillCategory: 'mental_health' },
          { id: 'in-my-control', name: 'Write down one thing I can control', emoji: '🧭', color: 'green', skillCategory: 'mental_health' },
        ],
      },
    ],
  },
  {
    id: 'mindful',
    label: 'Be more mindful and grateful',
    emoji: '🙏',
    question: 'What pulls you out of the moment?',
    options: [
      {
        id: 'phone',
        label: 'My phone',
        emoji: '📱',
        habits: [
          { id: 'meal-without-phone', name: 'Eat one meal without my phone', emoji: '🍽️', color: 'yellow', skillCategory: 'mental_health' },
          { id: 'walk-without-phone', name: 'Take a walk without my phone', emoji: '🚶', color: 'yellow', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'rushing',
        label: 'Always rushing',
        emoji: '🏃',
        habits: [
          { id: 'look-around', name: 'Stop for a minute and look around', emoji: '👀', color: 'yellow', skillCategory: 'mental_health' },
          { id: 'one-thing-slowly', name: 'Do one thing slowly on purpose', emoji: '🐢', color: 'yellow', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'busy-head',
        label: 'A busy head',
        emoji: '🌀',
        habits: [
          { id: 'meditate', name: 'Meditate for 5 minutes', emoji: '🧘', color: 'yellow', skillCategory: 'mental_health' },
          { id: 'silence', name: 'Sit in silence for 2 minutes', emoji: '🤫', color: 'yellow', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'for-granted',
        label: 'Taking good things for granted',
        emoji: '🌻',
        habits: [
          { id: 'three-good-things', name: 'Write down 3 things I am grateful for', emoji: '🙏', color: 'yellow', skillCategory: 'mental_health' },
          { id: 'photo-of-beauty', name: 'Take a photo of something beautiful', emoji: '📷', color: 'yellow', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'no-reflection',
        label: 'No time to look back',
        emoji: '📓',
        habits: [
          { id: 'one-line-day', name: 'Write one line about my day', emoji: '✍️', color: 'yellow', skillCategory: 'mental_health' },
          { id: 'name-feeling', name: 'Put a name to how I feel', emoji: '💭', color: 'yellow', skillCategory: 'mental_health' },
        ],
      },
    ],
  },
  {
    id: 'people',
    label: 'Strengthen social skills and relationships',
    emoji: '💬',
    question: 'What would you like to get better at?',
    options: [
      {
        id: 'touch',
        label: 'Staying in touch',
        emoji: '💌',
        habits: [
          { id: 'message-someone', name: 'Message someone I care about', emoji: '💬', color: 'pink', skillCategory: 'relationships' },
          { id: 'full-attention', name: '10 minutes of full attention for someone', emoji: '🤝', color: 'pink', skillCategory: 'relationships' },
        ],
      },
      {
        id: 'new',
        label: 'Meeting new people',
        emoji: '👋',
        habits: [
          { id: 'say-hello', name: 'Say hello to someone new', emoji: '👋', color: 'pink', skillCategory: 'relationships' },
          { id: 'ask-about-them', name: 'Ask someone about their day', emoji: '❓', color: 'pink', skillCategory: 'relationships' },
        ],
      },
      {
        id: 'listening',
        label: 'Listening',
        emoji: '👂',
        habits: [
          { id: 'listen', name: 'Let someone finish before I answer', emoji: '👂', color: 'pink', skillCategory: 'relationships' },
          { id: 'ask-back', name: 'Ask one follow-up question', emoji: '🗨️', color: 'pink', skillCategory: 'relationships' },
        ],
      },
      {
        id: 'speak-up',
        label: 'Speaking up',
        emoji: '📣',
        habits: [
          { id: 'say-opinion', name: 'Say what I think once today', emoji: '📣', color: 'pink', skillCategory: 'relationships' },
          { id: 'ask-for-something', name: 'Ask for one thing I need', emoji: '🙋', color: 'pink', skillCategory: 'relationships' },
        ],
      },
      {
        id: 'appreciate',
        label: 'Showing I care',
        emoji: '💐',
        habits: [
          { id: 'say-thanks', name: 'Say thank you to someone', emoji: '🙏', color: 'pink', skillCategory: 'relationships' },
          { id: 'compliment', name: 'Give someone a compliment', emoji: '💐', color: 'pink', skillCategory: 'relationships' },
        ],
      },
    ],
  },
  {
    id: 'routine',
    label: 'Keep a routine',
    emoji: '🔁',
    question: 'Where does your routine fall apart?',
    options: [
      {
        id: 'morning',
        label: 'In the morning',
        emoji: '🌅',
        habits: [
          { id: 'make-bed', name: 'Make my bed', emoji: '🛏️', color: 'yellow', skillCategory: 'focus' },
          { id: 'same-wake-up', name: 'Get up at the same time', emoji: '⏰', color: 'yellow', skillCategory: 'focus' },
        ],
      },
      {
        id: 'day',
        label: 'During the day',
        emoji: '☀️',
        habits: [
          { id: 'plan-day', name: 'Plan my day in the morning', emoji: '🗒️', color: 'yellow', skillCategory: 'focus' },
          { id: 'same-lunch', name: 'Eat lunch at the same time', emoji: '🥗', color: 'yellow', skillCategory: 'focus' },
        ],
      },
      {
        id: 'evening',
        label: 'In the evening',
        emoji: '🌆',
        habits: [
          { id: 'plan-tomorrow', name: 'Plan tomorrow in the evening', emoji: '🗓️', color: 'yellow', skillCategory: 'focus' },
          { id: 'tidy-up', name: 'Tidy up for 10 minutes', emoji: '🧹', color: 'yellow', skillCategory: 'focus' },
        ],
      },
      {
        id: 'bedtime',
        label: 'At bedtime',
        emoji: '🛌',
        habits: [
          { id: 'phone-away-before-bed', name: 'Phone away 30 minutes before bed', emoji: '🌙', color: 'yellow', skillCategory: 'focus' },
          { id: 'same-bedtime', name: 'Go to bed at the same time', emoji: '🛌', color: 'yellow', skillCategory: 'focus' },
        ],
      },
      {
        id: 'giving-up',
        label: 'After a few days',
        emoji: '📉',
        habits: [
          { id: 'small-version', name: 'Do one habit for just 2 minutes', emoji: '⏱️', color: 'yellow', skillCategory: 'focus' },
          { id: 'evening-check', name: 'Check my habits before bed', emoji: '✅', color: 'yellow', skillCategory: 'focus' },
        ],
      },
    ],
  },
  {
    id: 'confidence',
    label: 'Self-acceptance and confidence',
    emoji: '🌱',
    question: 'What makes it harder to feel good about yourself?',
    options: [
      {
        id: 'comparing',
        label: 'Comparing myself to others',
        emoji: '👀',
        habits: [
          { id: 'no-social-before-noon', name: 'No social media before noon', emoji: '📵', color: 'purple', skillCategory: 'mental_health' },
          { id: 'good-in-my-life', name: 'Write down one thing that is good in my life', emoji: '🌼', color: 'purple', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'critic',
        label: 'Being hard on myself',
        emoji: '🌧️',
        habits: [
          { id: 'kind-words', name: 'Say one kind thing to myself', emoji: '💜', color: 'purple', skillCategory: 'mental_health' },
          { id: 'like-about-me', name: 'Write down one thing I like about me', emoji: '🪞', color: 'purple', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'failing',
        label: 'Fear of failing',
        emoji: '🐌',
        habits: [
          { id: 'bit-scary', name: 'Do one thing that feels a bit scary', emoji: '🦁', color: 'purple', skillCategory: 'mental_health' },
          { id: 'keep-promise', name: 'Keep one small promise to myself', emoji: '🤞', color: 'purple', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'progress',
        label: 'Not seeing my progress',
        emoji: '🌫️',
        habits: [
          { id: 'small-win', name: 'Write down one small win', emoji: '⭐', color: 'purple', skillCategory: 'mental_health' },
          { id: 'better-than-before', name: 'Write down one thing I got better at', emoji: '📈', color: 'purple', skillCategory: 'mental_health' },
        ],
      },
      {
        id: 'pleasing',
        label: 'Saying yes to everyone',
        emoji: '🙈',
        habits: [
          { id: 'just-for-me', name: 'Do one thing just for me', emoji: '🎈', color: 'purple', skillCategory: 'mental_health' },
          { id: 'say-no', name: 'Say no to one thing I do not want', emoji: '✋', color: 'purple', skillCategory: 'mental_health' },
        ],
      },
    ],
  },
  {
    id: 'focus',
    label: 'Boost focus and productivity',
    emoji: '🎯',
    question: 'What gets in your way?',
    options: [
      {
        id: 'phone',
        label: 'My phone',
        emoji: '📱',
        habits: [
          { id: 'phone-other-room', name: 'Phone in another room while I work', emoji: '🚪', color: 'blue', skillCategory: 'focus' },
          { id: 'phone-free-morning', name: 'No phone for the first 30 minutes', emoji: '📴', color: 'blue', skillCategory: 'focus' },
        ],
      },
      {
        id: 'starting',
        label: 'Getting started',
        emoji: '🧗',
        habits: [
          { id: 'five-minutes-hard', name: 'Work on the hardest task for 5 minutes', emoji: '🚀', color: 'blue', skillCategory: 'focus' },
          { id: 'one-before-noon', name: 'Finish one small task before noon', emoji: '☀️', color: 'blue', skillCategory: 'focus' },
        ],
      },
      {
        id: 'too-much',
        label: 'Too much at once',
        emoji: '🗂️',
        habits: [
          { id: 'most-important-task', name: 'Pick the one task that matters most', emoji: '🎯', color: 'blue', skillCategory: 'focus' },
          { id: 'clear-desk', name: 'Clear my desk before I start', emoji: '🧹', color: 'blue', skillCategory: 'focus' },
        ],
      },
      {
        id: 'boring',
        label: 'Boring tasks',
        emoji: '🥱',
        habits: [
          { id: 'focus-session', name: 'One 25-minute focus session', emoji: '⏱️', color: 'blue', skillCategory: 'focus' },
          { id: 'boring-with-music', name: 'Do one boring task with music on', emoji: '🎧', color: 'blue', skillCategory: 'focus' },
        ],
      },
      {
        id: 'energy',
        label: 'Low energy',
        emoji: '🪫',
        habits: [
          { id: 'real-lunch-break', name: 'Take a lunch break away from my desk', emoji: '🥪', color: 'blue', skillCategory: 'focus' },
          { id: 'morning-water', name: 'Drink a glass of water in the morning', emoji: '💧', color: 'blue', skillCategory: 'focus' },
        ],
      },
    ],
  },
  {
    id: 'movement',
    label: 'Become more fit',
    emoji: '💪',
    question: 'What has held you back so far?',
    options: [
      {
        id: 'time',
        label: 'Not enough time',
        emoji: '⏰',
        habits: [
          { id: 'short-walk', name: '10-minute walk', emoji: '🚶', color: 'orange', skillCategory: 'physical_health' },
          { id: 'stairs', name: 'Take the stairs', emoji: '👟', color: 'orange', skillCategory: 'physical_health' },
        ],
      },
      {
        id: 'motivation',
        label: 'No motivation',
        emoji: '🛋️',
        habits: [
          { id: 'workout-clothes', name: 'Put on my workout clothes', emoji: '👕', color: 'orange', skillCategory: 'physical_health' },
          { id: 'one-song', name: 'Move to one song', emoji: '🎵', color: 'orange', skillCategory: 'physical_health' },
        ],
      },
      {
        id: 'where-to-start',
        label: 'Not knowing where to start',
        emoji: '🧭',
        habits: [
          { id: 'stretch', name: 'Stretch for 5 minutes', emoji: '🤸', color: 'orange', skillCategory: 'physical_health' },
          { id: 'squats', name: '10 squats', emoji: '🏋️', color: 'orange', skillCategory: 'physical_health' },
        ],
      },
      {
        id: 'sitting',
        label: 'Sitting all day',
        emoji: '🪑',
        habits: [
          { id: 'stand-up', name: 'Stand up once every hour', emoji: '🧍', color: 'orange', skillCategory: 'physical_health' },
          { id: 'loosen-shoulders', name: 'Loosen my neck and shoulders', emoji: '🙆', color: 'orange', skillCategory: 'physical_health' },
        ],
      },
      {
        id: 'challenge',
        label: 'Nothing, I want a challenge',
        emoji: '🔥',
        habits: [
          { id: 'cardio', name: '20 minutes of cardio', emoji: '🏃', color: 'orange', skillCategory: 'physical_health' },
          { id: 'push-ups', name: '20 push-ups', emoji: '💪', color: 'orange', skillCategory: 'physical_health' },
        ],
      },
    ],
  },
  {
    id: 'ambitions',
    label: 'Achieve my ambitions',
    emoji: '🏔️',
    question: 'What holds you back right now?',
    options: [
      {
        id: 'no-goal',
        label: 'No clear goal yet',
        emoji: '🧭',
        habits: [
          { id: 'future-idea', name: 'Write down one idea for my future', emoji: '💡', color: 'blue', skillCategory: 'career' },
          { id: 'try-something', name: 'Try one small new thing', emoji: '🎨', color: 'blue', skillCategory: 'career' },
        ],
      },
      {
        id: 'no-time',
        label: 'Finding the time',
        emoji: '⏳',
        habits: [
          { id: 'goal-minutes', name: '15 minutes for my goal', emoji: '⏳', color: 'blue', skillCategory: 'career' },
          { id: 'goal-before-phone', name: 'Work on my goal before I scroll', emoji: '🥇', color: 'blue', skillCategory: 'career' },
        ],
      },
      {
        id: 'motivation',
        label: 'Losing motivation',
        emoji: '🪫',
        habits: [
          { id: 'goal-reminder', name: 'Read my goal in the morning', emoji: '🏔️', color: 'blue', skillCategory: 'career' },
          { id: 'goal-why', name: 'Write down why my goal matters', emoji: '❤️', color: 'blue', skillCategory: 'career' },
        ],
      },
      {
        id: 'too-big',
        label: 'It feels too big',
        emoji: '⛰️',
        habits: [
          { id: 'one-step', name: 'Take one small step towards my goal', emoji: '🥾', color: 'blue', skillCategory: 'career' },
          { id: 'next-step', name: 'Write down my next step', emoji: '👣', color: 'blue', skillCategory: 'career' },
        ],
      },
      {
        id: 'skills',
        label: 'A lot to learn',
        emoji: '🎓',
        habits: [
          { id: 'learn-minutes', name: 'Learn something for 15 minutes', emoji: '🎓', color: 'blue', skillCategory: 'learning' },
          { id: 'read-pages', name: 'Read 5 pages', emoji: '📖', color: 'blue', skillCategory: 'learning' },
        ],
      },
    ],
  },
]

/** The start for someone who skipped the question. */
const GENERAL_START = ['short-walk', 'small-win', 'make-bed']

const AREAS_BY_ID = new Map(FOCUS_AREAS.map((area) => [area.id as string, area]))

export function focusAreaOf(id: FocusAreaId): FocusArea {
  return AREAS_BY_ID.get(id) as FocusArea
}

function knownOptions(area: FocusAreaId, value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return focusAreaOf(area).options.flatMap((option) => (value.includes(option.id) ? [option.id] : []))
}

/**
 * A stored answer: the known areas, each once and in order, with their follow-up answers (`details` maps an area id to option ids).
 */
export function parseFocusAnswers(areas: unknown, details: unknown): FocusAnswer[] {
  if (!Array.isArray(areas)) return []
  const known = areas.filter((id): id is FocusAreaId => typeof id === 'string' && AREAS_BY_ID.has(id))
  const chosen = (details && typeof details === 'object' ? details : {}) as Record<string, unknown>
  return [...new Set(known)].map((area) => ({
    area,
    options: knownOptions(area, chosen[area]),
  }))
}

/** Adds or removes an area. */
export function toggleFocusArea(answers: readonly FocusAnswer[], area: FocusAreaId): FocusAnswer[] {
  if (answers.some((answer) => answer.area === area)) {
    return answers.filter((answer) => answer.area !== area)
  }
  return [...answers, { area, options: [] }]
}

/** Adds or removes one answer to an area's follow-up question. */
export function toggleFocusOption(
  answers: readonly FocusAnswer[],
  area: FocusAreaId,
  option: string
): FocusAnswer[] {
  return answers.map((answer) =>
    answer.area === area
      ? {
          area,
          options: answer.options.includes(option)
            ? answer.options.filter((id) => id !== option)
            : [...answer.options, option],
        }
      : answer
  )
}

/** The first of each list, then the second of each, and so on. */
function takeTurns<T>(lists: readonly (readonly T[])[]): T[] {
  const rounds = Math.max(0, ...lists.map((list) => list.length))
  return Array.from({ length: rounds }).flatMap((_, round) =>
    lists.flatMap((list) => (round < list.length ? [list[round]] : []))
  )
}

const habitsOf = (options: readonly FocusOption[]) => takeTurns(options.map((option) => option.habits))

/**
 * Small habits for the chosen areas, taking turns between them so each area is
 * heard. An answered follow-up question narrows its area to the habits that
 * fit, until the user has them all. There are as many habits as areas, and at
 * least `FIRST_HABITS`. `exclude` holds names of habits the user already has.
 */
export function suggestHabits(
  answers: readonly FocusAnswer[],
  { exclude = [] }: { exclude?: readonly string[] } = {}
): HabitSuggestion[] {
  const taken = new Set(exclude.map(normalizeHabitName))
  const free = (habits: readonly HabitSuggestion[]) =>
    habits.filter((habit) => !taken.has(normalizeHabitName(habit.name)))

  const pools = answers.length
    ? answers.map((answer) => {
        const area = focusAreaOf(answer.area)
        const fitting = free(habitsOf(area.options.filter((option) => answer.options.includes(option.id))))
        return fitting.length > 0 ? fitting : free(habitsOf(area.options))
      })
    : [free(GENERAL_START.flatMap((id) => FOCUS_AREAS.flatMap((area) => habitsOf(area.options)).filter((habit) => habit.id === id)))]

  return takeTurns(pools).slice(0, Math.max(FIRST_HABITS, answers.length))
}
