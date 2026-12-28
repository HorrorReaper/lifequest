import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PromptTopicView } from '@/components/prompts/PromptTopicView'
import { promptWritePath } from '@/lib/prompts/categories'
import { promptsIn } from '@/lib/prompts/library'

vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))

afterEach(cleanup)

const prompts = promptsIn('routine').slice(0, 3)
const deck = [prompts[2], prompts[0], prompts[1]]
const writeLink = () => screen.getByRole('link', { name: 'Write about this' }).getAttribute('href')

describe('PromptTopicView', () => {
  it('deals one prompt at a time and starts over after the last', () => {
    render(<PromptTopicView prompts={prompts} deck={deck} />)
    for (const prompt of [...deck, deck[0]]) {
      expect(writeLink()).toBe(promptWritePath(prompt))
      fireEvent.click(screen.getByRole('button', { name: 'Another one' }))
    }
  })

  it('opens the full list in the library order, each prompt leading to its page', () => {
    render(<PromptTopicView prompts={prompts} deck={deck} />)
    const toggle = screen.getByRole('button', { name: 'See all 3' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide the list' }).getAttribute('aria-expanded')).toBe('true')
    const links = within(screen.getByRole('list')).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(prompts.map(promptWritePath))
    expect(screen.getByRole('link', { name: prompts[1].text })).toBeTruthy()
  })
})
