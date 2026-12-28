import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PromptPicker } from '@/components/prompts/PromptPicker'
import { promptsIn } from '@/lib/prompts/library'

vi.mock('next/font/google', () => ({ Fraunces: () => ({ variable: 'display' }) }))

afterEach(cleanup)

describe('PromptPicker', () => {
  it('leads from a topic to its prompts, back again, and hands over the chosen one', async () => {
    const onPick = vi.fn()
    render(<PromptPicker onPick={onPick} />)
    fireEvent.click(screen.getByRole('button', { name: 'Need a prompt?' }))

    fireEvent.click(await screen.findByRole('button', { name: /^Routine/ }))
    expect(await screen.findByRole('button', { name: promptsIn('routine')[0].text })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'All topics' }))
    fireEvent.click(screen.getByRole('button', { name: /^Self-discovery/ }))

    const last = promptsIn('discovery')[29].text
    fireEvent.click(await screen.findByRole('button', { name: last }))
    expect(onPick).toHaveBeenCalledExactlyOnceWith(last)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
