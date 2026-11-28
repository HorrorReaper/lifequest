import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantScreen } from './AssistantScreen'

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), toast: vi.fn(), fetch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))

const reply = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response)

beforeEach(() => {
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.fetch.mockReset()
  mocks.refresh.mockReset()
  mocks.toast.mockReset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('AssistantScreen', () => {
  it('starts with both questions and a hint', () => {
    render(<AssistantScreen />)
    expect(screen.getByRole('button', { name: 'Was steht heute an?' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Was sollte ich als Nächstes tun?' })).toBeTruthy()
    expect(screen.getByText('Tippe links auf eine Frage.')).toBeTruthy()
  })

  it('asks the chat and renders the reply as markdown', async () => {
    mocks.fetch.mockReturnValue(reply({ reply: 'Heute:\n\n- **Bericht** um 9 Uhr\n- Sport', action: { type: 'none', status: 'none' } }))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))

    const [url, init] = mocks.fetch.mock.calls[0]
    expect(url).toBe('/api/chat')
    expect(JSON.parse(init.body)).toEqual({ messages: [{ role: 'user', content: 'Was steht heute an?' }] })
    expect(await screen.findByText('Bericht')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(mocks.toast).not.toHaveBeenCalled()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('shows the thinking state and blocks the tiles while waiting', async () => {
    let resolve: (value: Response) => void = () => {}
    mocks.fetch.mockReturnValue(new Promise<Response>((r) => (resolve = r)))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was sollte ich als Nächstes tun?' }))
    expect(screen.getByText('JARVIS denkt nach …')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Was steht heute an?' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => resolve(await reply({ reply: 'Den Bericht.', action: { type: 'none', status: 'none' } })))
    expect(await screen.findByText('Den Bericht.')).toBeTruthy()
  })

  it('reports a change made by the chat and refreshes', async () => {
    mocks.fetch.mockReturnValue(reply({ reply: 'Erledigt.', action: { type: 'complete_task', status: 'completed' } }))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    expect(await screen.findByText('✓ Aufgabe abgehakt')).toBeTruthy()
    expect(mocks.toast).toHaveBeenCalledWith('Aufgabe abgehakt')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('explains a missing consent and retries the last question', async () => {
    mocks.fetch.mockReturnValueOnce(reply({ error: 'Enable…' }, 403))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    expect(await screen.findByText('Schalte den Assistenten in LifeQuest unter Einstellungen ein.')).toBeTruthy()
    mocks.fetch.mockReturnValueOnce(reply({ reply: 'Jetzt geht es.', action: { type: 'none', status: 'none' } }))
    await userEvent.click(screen.getByRole('button', { name: 'Erneut fragen' }))
    expect(await screen.findByText('Jetzt geht es.')).toBeTruthy()
    expect(JSON.parse(mocks.fetch.mock.calls[1][1].body).messages[0].content).toBe('Was steht heute an?')
  })

  it('handles a network failure', async () => {
    mocks.fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AssistantScreen />)
    await userEvent.click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    expect(await screen.findByText('JARVIS konnte gerade nicht antworten.')).toBeTruthy()
  })

  it('gives up after 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mocks.fetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
        ),
    )
    render(<AssistantScreen />)
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Was steht heute an?' }))
    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    await waitFor(() => expect(screen.getByText('JARVIS hat zu lange auf eine Antwort gewartet.')).toBeTruthy())
  })
})
