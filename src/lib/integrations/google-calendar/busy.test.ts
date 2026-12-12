// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { GoogleApiError, type CalendarEventEntry, type CalendarListEntry } from './client'
import { eventWindow, loadBusyEvents } from './busy'

const DATE = '2026-12-12'
/** UTC+1 in December. */
const BERLIN = 'Europe/Berlin'

function fakeClient(calendars: CalendarListEntry[], events: Record<string, CalendarEventEntry[] | Error>) {
  return {
    listCalendars: vi.fn(async () => calendars),
    listEvents: vi.fn(async (calendarId: string) => {
      const result = events[calendarId]
      if (result instanceof Error) throw result
      return result ?? []
    }),
  }
}

const timed = (id: string, start: string, end: string, extra: Partial<CalendarEventEntry> = {}): CalendarEventEntry => ({
  id,
  summary: id,
  start: { dateTime: start },
  end: { dateTime: end },
  ...extra,
})

const work: CalendarListEntry = { id: 'work', summary: 'Work', selected: true }

describe('eventWindow', () => {
  it('asks Google for a day either side in UTC', () => {
    expect(eventWindow(DATE)).toEqual({ timeMin: '2026-12-11T00:00:00Z', timeMax: '2026-12-14T00:00:00Z' })
  })
})

describe('loadBusyEvents', () => {
  it('reads only the calendars ticked as visible', async () => {
    const client = fakeClient(
      [work, { id: 'hidden', summary: 'Hidden', selected: false }, { id: 'unset', summary: 'Unset' }],
      { work: [timed('Standup', '2026-12-12T09:00:00+01:00', '2026-12-12T09:15:00+01:00')] }
    )
    const result = await loadBusyEvents(client, DATE, BERLIN)
    expect(client.listCalendars).toHaveBeenCalledWith()
    expect(client.listEvents).toHaveBeenCalledTimes(1)
    expect(client.listEvents).toHaveBeenCalledWith('work', eventWindow(DATE))
    expect(result).toEqual({
      events: [{ id: 'Standup', title: 'Standup', calendarTitle: 'Work', startMinutes: 540, endMinutes: 555 }],
      allDay: [],
    })
  })

  it('skips a calendar that answers 403 or 404 and throws other failures', async () => {
    const calendars = [
      { id: 'a', summary: 'A', selected: true },
      { id: 'b', summary: 'B', selected: true },
    ]
    const ok = [timed('Call', '2026-12-12T10:00:00+01:00', '2026-12-12T11:00:00+01:00')]
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(403, 'forbidden', 'No access'), b: ok }), DATE, BERLIN)
    ).resolves.toMatchObject({ events: [{ id: 'Call' }] })
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(404, 'notFound', 'Gone'), b: ok }), DATE, BERLIN)
    ).resolves.toMatchObject({ events: [{ id: 'Call' }] })
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(500, '', 'Backend error'), b: ok }), DATE, BERLIN)
    ).rejects.toMatchObject({ status: 500 })
  })

  it('throws when a calendar is rate limited instead of showing a partly empty day', async () => {
    const calendars = [
      { id: 'a', summary: 'A', selected: true },
      { id: 'b', summary: 'B', selected: true },
    ]
    const ok = [timed('Call', '2026-12-12T10:00:00+01:00', '2026-12-12T11:00:00+01:00')]
    for (const reason of ['rateLimitExceeded', 'userRateLimitExceeded']) {
      await expect(
        loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(403, reason, 'Rate Limit Exceeded'), b: ok }), DATE, BERLIN)
      ).rejects.toMatchObject({ status: 403, reason })
    }
    await expect(
      loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(403, 'forbidden', 'No access'), b: ok }), DATE, BERLIN)
    ).resolves.toMatchObject({ events: [{ id: 'Call' }] })
  })

  it('throws when a calendar hit its daily quota instead of showing a free day', async () => {
    const calendars = [
      { id: 'a', summary: 'A', selected: true },
      { id: 'b', summary: 'B', selected: true },
    ]
    const ok = [timed('Call', '2026-12-12T10:00:00+01:00', '2026-12-12T11:00:00+01:00')]
    for (const reason of ['dailyLimitExceeded', 'quotaExceeded']) {
      await expect(
        loadBusyEvents(fakeClient(calendars, { a: new GoogleApiError(403, reason, 'Quota'), b: ok }), DATE, BERLIN)
      ).rejects.toMatchObject({ status: 403, reason })
    }
  })

  it('leaves out LifeQuest events, cancelled, free and declined events', async () => {
    const at = (id: string, extra: Partial<CalendarEventEntry>) =>
      timed(id, '2026-12-12T12:00:00+01:00', '2026-12-12T13:00:00+01:00', extra)
    const client = fakeClient([work], {
      work: [
        at('own', { extendedProperties: { private: { lifequestBlockId: 'b1' } } }),
        at('cancelled', { status: 'cancelled' }),
        at('free', { transparency: 'transparent' }),
        at('declined', {
          attendees: [
            { self: false, responseStatus: 'accepted' },
            { self: true, responseStatus: 'declined' },
          ],
        }),
        at('kept', { attendees: [{ self: true, responseStatus: 'accepted' }] }),
      ],
    })
    expect((await loadBusyEvents(client, DATE, BERLIN)).events.map((event) => event.id)).toEqual(['kept'])
  })

  it('puts all-day events of the plan day in allDay', async () => {
    const client = fakeClient([work], {
      work: [
        { id: 'today', summary: 'Holiday', start: { date: '2026-12-12' }, end: { date: '2026-12-13' } },
        { id: 'trip', summary: 'Trip', start: { date: '2026-12-10' }, end: { date: '2026-12-14' } },
        { id: 'tomorrow', summary: 'Tomorrow', start: { date: '2026-12-13' }, end: { date: '2026-12-14' } },
        { id: 'yesterday', summary: 'Yesterday', start: { date: '2026-12-11' }, end: { date: '2026-12-12' } },
      ],
    })
    expect(await loadBusyEvents(client, DATE, BERLIN)).toEqual({
      events: [],
      allDay: [
        { id: 'today', title: 'Holiday' },
        { id: 'trip', title: 'Trip' },
      ],
    })
  })

  it('shows a free all-day event as a chip but leaves out a free timed one', async () => {
    const client = fakeClient([work], {
      work: [
        { id: 'free-day', summary: 'Birthday', transparency: 'transparent', start: { date: '2026-12-12' }, end: { date: '2026-12-13' } },
        { id: 'cancelled-day', status: 'cancelled', start: { date: '2026-12-12' }, end: { date: '2026-12-13' } },
        timed('free-timed', '2026-12-12T12:00:00+01:00', '2026-12-12T13:00:00+01:00', { transparency: 'transparent' }),
      ],
    })
    expect(await loadBusyEvents(client, DATE, BERLIN)).toEqual({
      events: [],
      allDay: [{ id: 'free-day', title: 'Birthday' }],
    })
  })

  it('shows a timed event that covers the whole plan day as a chip, not a fixed span', async () => {
    const wholeDay = timed('trip', '2026-12-11T10:00:00+01:00', '2026-12-13T18:00:00+01:00', { summary: 'Conference' })
    const client = fakeClient(
      [work, { id: 'team', summary: 'Team', selected: true }],
      {
        work: [wholeDay, timed('evening', '2026-12-12T18:00:00+01:00', '2026-12-12T23:00:00+01:00')],
        team: [wholeDay],
      }
    )
    expect(await loadBusyEvents(client, DATE, BERLIN)).toEqual({
      events: [{ id: 'evening', title: 'evening', calendarTitle: 'Work', startMinutes: 1080, endMinutes: 1380 }],
      allDay: [{ id: 'trip', title: 'Conference' }],
    })
  })

  it('shows an Out-of-office event as a chip, not a fixed span', async () => {
    const client = fakeClient([work], {
      work: [
        timed('ooo', '2026-12-12T09:00:00+01:00', '2026-12-12T17:00:00+01:00', { eventType: 'outOfOffice' }),
        { ...timed('ooo-untitled', '2026-12-12T09:00:00+01:00', '2026-12-12T17:00:00+01:00', { eventType: 'outOfOffice' }), summary: '' },
        timed('declined-ooo', '2026-12-12T09:00:00+01:00', '2026-12-12T17:00:00+01:00', {
          eventType: 'outOfOffice',
          attendees: [{ self: true, responseStatus: 'declined' }],
        }),
        timed('focus', '2026-12-12T09:00:00+01:00', '2026-12-12T17:00:00+01:00', { eventType: 'focusTime' }),
      ],
    })
    expect(await loadBusyEvents(client, DATE, BERLIN)).toEqual({
      events: [{ id: 'focus', title: 'focus', calendarTitle: 'Work', startMinutes: 540, endMinutes: 1020 }],
      allDay: [
        { id: 'ooo', title: 'ooo' },
        { id: 'ooo-untitled', title: 'Busy' },
      ],
    })
  })

  it('cuts events at both midnights of the plan day and drops those outside it', async () => {
    const client = fakeClient([work], {
      work: [
        timed('overnight-in', '2026-12-11T22:00:00Z', '2026-12-12T00:30:00Z'), // 23:00–01:30 in Berlin
        timed('overnight-out', '2026-12-12T22:30:00Z', '2026-12-13T01:00:00Z'), // 23:30–02:00 in Berlin
        timed('next-day', '2026-12-12T23:00:00Z', '2026-12-13T00:00:00Z'), // 00:00–01:00 on the 13th
        timed('day-before', '2026-12-11T10:00:00Z', '2026-12-11T11:00:00Z'),
      ],
    })
    expect((await loadBusyEvents(client, DATE, BERLIN)).events).toEqual([
      { id: 'overnight-in', title: 'overnight-in', calendarTitle: 'Work', startMinutes: 0, endMinutes: 90 },
      { id: 'overnight-out', title: 'overnight-out', calendarTitle: 'Work', startMinutes: 1410, endMinutes: 1440 },
    ])
  })

  it('converts times from the event offset to the profile timezone', async () => {
    const client = fakeClient([work], {
      work: [timed('NY call', '2026-12-12T09:00:00-05:00', '2026-12-12T10:00:00-05:00')],
    })
    expect((await loadBusyEvents(client, DATE, BERLIN)).events[0]).toMatchObject({ startMinutes: 900, endMinutes: 960 })
    expect((await loadBusyEvents(client, DATE, 'America/New_York')).events[0]).toMatchObject({
      startMinutes: 540,
      endMinutes: 600,
    })
  })

  it('names an untitled event "Busy", uses the calendar name, sorts by start and keeps a shared event once', async () => {
    const client = fakeClient(
      [
        { id: 'work', summary: 'work@example.com', summaryOverride: 'Work', selected: true },
        { id: 'team', summary: 'Team', selected: true },
      ],
      {
        work: [
          timed('late', '2026-12-12T15:00:00+01:00', '2026-12-12T16:00:00+01:00'),
          { ...timed('untitled', '2026-12-12T08:00:00+01:00', '2026-12-12T08:30:00+01:00'), summary: '  ' },
        ],
        team: [timed('late', '2026-12-12T15:00:00+01:00', '2026-12-12T16:00:00+01:00')],
      }
    )
    expect((await loadBusyEvents(client, DATE, BERLIN)).events).toEqual([
      { id: 'untitled', title: 'Busy', calendarTitle: 'Work', startMinutes: 480, endMinutes: 510 },
      { id: 'late', title: 'late', calendarTitle: 'Work', startMinutes: 900, endMinutes: 960 },
    ])
  })
})
