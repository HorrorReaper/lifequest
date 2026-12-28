import { describe, expect, it } from 'vitest'
import {
  appendPrompt,
  PROMPT_CATEGORIES,
  PROMPT_CATEGORY_IDS,
  promptCategoryBySlug,
  PROMPT_TEMPLATE_ID,
  promptWritePath,
} from '@/lib/prompts/categories'
import { findLibraryPrompt, LIBRARY_SIZE, promptsIn, publicPromptsIn, shuffled } from '@/lib/prompts/library'

const everyPrompt = PROMPT_CATEGORY_IDS.flatMap((id) => promptsIn(id))

describe('the prompt library', () => {
  it('has thirty prompts in each of ten categories, no text twice', () => {
    expect(PROMPT_CATEGORIES.map(({ id }) => id)).toEqual([...PROMPT_CATEGORY_IDS])
    for (const id of PROMPT_CATEGORY_IDS) expect(promptsIn(id)).toHaveLength(30)
    expect(LIBRARY_SIZE).toBe(300)
    expect(new Set(everyPrompt.map(({ text }) => text.toLowerCase())).size).toBe(300)
    expect(new Set(everyPrompt.map(({ id }) => id)).size).toBe(300)
  })

  it('keeps every prompt within what the database stores', () => {
    for (const { text } of everyPrompt) {
      expect(text).toBe(text.trim())
      expect(text.length).toBeGreaterThan(0)
      expect(text.length).toBeLessThanOrEqual(500)
    }
  })

  it('gives every category an address that can be tracked and linked', () => {
    const slugs = PROMPT_CATEGORIES.map(({ slug }) => slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9-]+$/)
    expect(promptCategoryBySlug('future-vision')?.id).toBe('future')
    expect(promptCategoryBySlug('nope')).toBeNull()
  })

  it('shows visitors the first ten of a category', () => {
    expect(publicPromptsIn('stress')).toEqual(promptsIn('stress').slice(0, 10))
  })

  it('shuffles a copy without losing a prompt', () => {
    const prompts = promptsIn('focus')
    const before = [...prompts]
    const deck = shuffled(prompts)
    expect(prompts).toEqual(before)
    expect(new Set(deck)).toEqual(new Set(prompts))
    expect(deck).toHaveLength(30)
  })

  it('finds a prompt by the id in its link', () => {
    const prompt = promptsIn('future')[2]
    expect(findLibraryPrompt(prompt.id)).toEqual(prompt)
    expect(promptWritePath(prompt)).toBe(`/journal/new/${PROMPT_TEMPLATE_ID}?prompt=future-3`)
    expect(findLibraryPrompt('future-99')).toBeNull()
    expect(findLibraryPrompt(undefined)).toBeNull()
  })
})

describe('appendPrompt', () => {
  it('puts the prompt under what is written, bold in Markdown', () => {
    expect(appendPrompt('', 'Why?', false)).toBe('Why?\n\n')
    expect(appendPrompt('A long day.\n', 'Why?', true)).toBe('A long day.\n\n**Why?**\n\n')
  })
})
