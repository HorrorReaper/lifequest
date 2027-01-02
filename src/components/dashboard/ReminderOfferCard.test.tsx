import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const push = vi.hoisted(() => ({
  pushSupport: vi.fn(),
  enablePush: vi.fn(),
  vapidPublicKey: vi.fn(),
}))
vi.mock('@/lib/push-client', () => push)

import { ReminderOfferCard, type OfferedReminder } from './ReminderOfferCard'
import { installLocalStorageStub } from '../../../test/local-storage-stub'

const BOTH: OfferedReminder[] = [
  { kind: 'daily_plan', time: '08:00' },
  { kind: 'evening_review', time: '20:00' },
]
const TITLE = 'Want a reminder tomorrow?'

function renderCard(reminders = BOTH) {
  return render(<ReminderOfferCard userId="user-1" reminders={reminders} />)
}

/** Lets the browser check that decides on the offer finish. */
async function settle() {
  await waitFor(() => expect(push.vapidPublicKey).toHaveBeenCalled())
  await Promise.resolve()
}

beforeEach(() => {
  vi.clearAllMocks()
  installLocalStorageStub()
  vi.stubGlobal('Notification', { permission: 'default' })
  push.pushSupport.mockReturnValue('supported')
  push.vapidPublicKey.mockReturnValue('public-key')
  push.enablePush.mockResolvedValue({ ok: true })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ReminderOfferCard', () => {
  it('turns on both reminders, and only after the tap', async () => {
    renderCard()
    expect(await screen.findByRole('heading', { name: TITLE })).toBeTruthy()
    expect(screen.getByText('· 08:00')).toBeTruthy()
    expect(push.enablePush).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Remind me' }))

    expect(await screen.findByText('You will be reminded on this device.')).toBeTruthy()
    expect(push.enablePush.mock.calls).toEqual([['daily_plan'], ['evening_review']])
  })

  it('leaves out a reminder that was switched off', async () => {
    renderCard()
    fireEvent.click(await screen.findByRole('switch', { name: /Plan your day/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Remind me' }))

    expect(await screen.findByText('You will be reminded on this device.')).toBeTruthy()
    expect(push.enablePush.mock.calls).toEqual([['evening_review']])
  })

  it('has nothing to turn on with both switched off', async () => {
    renderCard()
    fireEvent.click(await screen.findByRole('switch', { name: /Plan your day/ }))
    fireEvent.click(screen.getByRole('switch', { name: /Evening review/ }))

    expect((screen.getByRole('button', { name: 'Remind me' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('stays away after "Not now"', async () => {
    const { unmount } = renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(TITLE)).toBeNull()

    unmount()
    push.vapidPublicKey.mockClear()
    renderCard()
    await settle()
    expect(screen.queryByText(TITLE)).toBeNull()
  })

  it('says how to allow notifications when they are refused', async () => {
    push.enablePush.mockResolvedValue({ ok: false, reason: 'denied' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Remind me' }))

    expect((await screen.findByRole('alert')).textContent).toMatch(/Notifications are blocked/)
    expect(push.enablePush).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Not now' })).toBeTruthy()
  })

  it('keeps the offer when saving fails, so it can be tried again', async () => {
    push.enablePush.mockResolvedValueOnce({ ok: false, reason: 'failed' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Remind me' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Try again/)

    fireEvent.click(screen.getByRole('button', { name: 'Remind me' }))
    expect(await screen.findByText('You will be reminded on this device.')).toBeTruthy()
  })

  it('explains the home screen on an iPhone instead of showing switches', async () => {
    push.pushSupport.mockReturnValue('ios-needs-install')
    renderCard()

    expect(await screen.findByText(/Add to Home Screen/)).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remind me' })).toBeNull()
  })

  it.each([
    ['the browser has no notifications', () => push.pushSupport.mockReturnValue('unsupported')],
    ['push is not configured', () => push.vapidPublicKey.mockReturnValue(null)],
    ['notifications are already blocked', () => vi.stubGlobal('Notification', { permission: 'denied' })],
  ])('shows nothing when %s', async (_, arrange) => {
    arrange()
    const { container } = renderCard()
    await settle()
    expect(container.innerHTML).toBe('')
  })

  it('shows nothing without a reminder to offer', async () => {
    const { container } = renderCard([])
    await settle()
    expect(container.innerHTML).toBe('')
  })
})
