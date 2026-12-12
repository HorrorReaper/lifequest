import type { DayPlanBlock } from '@/lib/types'
import type { ConnectionStatus } from '../types'

export type { ConnectionStatus }

export interface CalendarSettings {
  calendarId: string | null
  calendarTitle: string | null
}

export const EMPTY_CALENDAR_SETTINGS: CalendarSettings = { calendarId: null, calendarTitle: null }

/** A calendar the admin can write to, for the picker. */
export interface CalendarSummary {
  id: string
  title: string
  primary: boolean
}

/** What GET /api/integrations/google-calendar returns; never the token. */
export interface CalendarConnectionView {
  status: ConnectionStatus | 'none'
  calendarId: string | null
  calendarTitle: string | null
  lastSyncedAt: string | null
  lastError: string | null
  syncedCount: number
}

/** One row of calendar_synced_blocks. */
export interface CalendarSyncedRow {
  planDate: string
  blockId: string
  calendarId: string
  eventId: string
  contentHash: string
}

/** A day_plans row as the sync reads it. */
export interface PlanForSync {
  planDate: string
  blocks: DayPlanBlock[]
}

/** A timed Google event on the planned day, in minutes from 00:00 (0..1440) in the profile timezone. */
export interface BusyEvent {
  id: string
  title: string
  calendarTitle: string
  startMinutes: number
  endMinutes: number
}

export interface AllDayEvent {
  id: string
  title: string
}

export type ConnectReason = 'denied' | 'state' | 'scopes' | 'exchange' | 'config' | 'forbidden' | 'failed'

/** The card's sentence for /settings?google-calendar=error&reason=<code>. */
export const CONNECT_REASON_MESSAGES: Record<ConnectReason, string> = {
  denied: 'Google Calendar was not connected: access was cancelled at Google.',
  state: 'The Google sign-in expired or did not match. Try connecting again.',
  scopes: 'Google did not grant access to your calendars. Connect again and allow both permissions.',
  exchange: 'Google did not accept the sign-in. Try connecting again.',
  config: 'Google Calendar is not configured on this server.',
  forbidden: 'Only a trusted admin can connect Google Calendar.',
  failed: 'Connecting Google Calendar failed. Try again.',
}
