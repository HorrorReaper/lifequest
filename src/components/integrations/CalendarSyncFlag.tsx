'use client'

import { useEffect } from 'react'
import { setCalendarSyncEnabled } from '@/lib/integrations/google-calendar/request-sync'

/** Turns the after-save Google Calendar sync on for this session; renders nothing. */
export function CalendarSyncFlag({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    setCalendarSyncEnabled(enabled)
    return () => setCalendarSyncEnabled(false)
  }, [enabled])
  return null
}
