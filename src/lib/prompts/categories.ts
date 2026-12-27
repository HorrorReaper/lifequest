/**
 * The prompt library's categories and rules (docs/features/prompt-library.md).
 * Holds no prompt texts, so any client component can import it; the texts are
 * in `library.ts`.
 */

/** In display order: the areas onboarding asks about, then two general ones. */
export const PROMPT_CATEGORY_IDS = [
  'stress',
  'mindfulness',
  'relationships',
  'routine',
  'confidence',
  'focus',
  'fitness',
  'ambition',
  'discovery',
  'future',
] as const
export type PromptCategoryId = (typeof PROMPT_CATEGORY_IDS)[number]

export interface PromptCategory {
  id: PromptCategoryId
  /** The address of its pages: /prompts/<slug> and /journal/prompts/<slug>. */
  slug: string
  emoji: string
  title: string
  /** One line on what the prompts are about. */
  description: string
  /** The public page's heading, worded the way people search for it. */
  publicTitle: string
  /** Shown above the prompts where a topic needs a word of care. */
  note?: string
}

export interface LibraryPrompt {
  /** `<category>-<position>`, used in links only; an entry stores the text. */
  id: string
  category: PromptCategoryId
  text: string
}

/** How many prompts of each category visitors see without an account. */
export const PUBLIC_PROMPTS_PER_CATEGORY = 10

export const PROMPT_CATEGORIES: readonly PromptCategory[] = [
  {
    id: 'stress',
    slug: 'stress-and-anxiety',
    emoji: '🌊',
    title: 'Stress & anxiety',
    description: 'Get worries out of your head and find some calm.',
    publicTitle: 'Journaling prompts for stress and anxiety',
    note: 'Writing can help you sort your thoughts, but it does not replace professional help. If things feel like too much, please talk to someone you trust or a doctor.',
  },
  {
    id: 'mindfulness',
    slug: 'mindfulness-and-gratitude',
    emoji: '🌿',
    title: 'Mindfulness & gratitude',
    description: 'Notice what is here and what is already good.',
    publicTitle: 'Journaling prompts for mindfulness and gratitude',
  },
  {
    id: 'relationships',
    slug: 'relationships',
    emoji: '🤝',
    title: 'Relationships & social skills',
    description: 'Think about the people in your life and how you meet them.',
    publicTitle: 'Journaling prompts for relationships',
  },
  {
    id: 'routine',
    slug: 'routine-and-habits',
    emoji: '🔁',
    title: 'Routine',
    description: 'Find out what keeps your days together.',
    publicTitle: 'Journaling prompts for routines and habits',
  },
  {
    id: 'confidence',
    slug: 'self-acceptance-and-confidence',
    emoji: '🌻',
    title: 'Self-acceptance & confidence',
    description: 'Be kinder to yourself and see what you can do.',
    publicTitle: 'Journaling prompts for self-acceptance and confidence',
  },
  {
    id: 'focus',
    slug: 'focus-and-productivity',
    emoji: '🎯',
    title: 'Focus & productivity',
    description: 'Look at where your time goes and what deserves it.',
    publicTitle: 'Journaling prompts for focus and productivity',
  },
  {
    id: 'fitness',
    slug: 'fitness-and-body',
    emoji: '💪',
    title: 'Fitness & body',
    description: 'Listen to your body and move because it feels good.',
    publicTitle: 'Journaling prompts for fitness and your body',
  },
  {
    id: 'ambition',
    slug: 'ambitions-and-goals',
    emoji: '⛰️',
    title: 'Ambitions & goals',
    description: 'Get clear on what you want and the next step to it.',
    publicTitle: 'Journaling prompts for goals and ambitions',
  },
  {
    id: 'discovery',
    slug: 'self-discovery',
    emoji: '🧭',
    title: 'Self-discovery',
    description: 'Get to know yourself a little better.',
    publicTitle: 'Journaling prompts for self-discovery',
  },
  {
    id: 'future',
    slug: 'future-vision',
    emoji: '🔭',
    title: 'Future vision',
    description: 'Picture the life you would like to have.',
    publicTitle: 'Journaling prompts for your future self',
  },
]

export function promptCategory(id: PromptCategoryId): PromptCategory {
  return PROMPT_CATEGORIES.find((category) => category.id === id)!
}

export function promptCategoryBySlug(slug: string): PromptCategory | null {
  return PROMPT_CATEGORIES.find((category) => category.slug === slug) ?? null
}

/**
 * The system template an answer is written into, seeded by
 * supabase/migrations/20261228120000_prompt_library.sql. It only makes sense
 * with a prompt, so lists of templates to start from leave it out.
 */
export const PROMPT_TEMPLATE_ID = '6b0f3a5e-92d1-4c7b-8a46-1e5d7c2f9b30'

export const PROMPTS_PATH = '/journal/prompts'
/** Where visitors find the first few prompts of each category. */
export const PUBLIC_PROMPTS_PATH = '/prompts'

export function promptCategoryPath(category: PromptCategory): string {
  return `${PROMPTS_PATH}/${category.slug}`
}

/** Opens the writing page with a prompt as its question. */
export function promptWritePath(prompt: Pick<LibraryPrompt, 'id'>): string {
  return `/journal/new/${PROMPT_TEMPLATE_ID}?prompt=${encodeURIComponent(prompt.id)}`
}

/**
 * What was written so far with a prompt added under it, ready to be answered:
 * the prompt gets its own paragraph (bold where the field takes Markdown).
 */
export function appendPrompt(text: string, prompt: string, markdown: boolean): string {
  const written = text.trimEnd()
  return `${written ? `${written}\n\n` : ''}${markdown ? `**${prompt}**` : prompt}\n\n`
}
