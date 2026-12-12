'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { CalendarSummary } from '@/lib/integrations/google-calendar/types'

/** How long to wait before asking again when another sync run holds the lock. */
const LOCKED_RETRY_MS = 3000

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return body as T
}

interface GoogleCalendarDialogProps {
  currentCalendarId: string | null
  /** Closed by the user or after the sync finished; the card reloads its status. */
  onClose: () => void
}

/**
 * Picks the calendar the plan goes to, then sends everything once. Mounted
 * only while open, so every opening starts fresh; state is set in effects
 * only after an await (react-hooks/set-state-in-effect).
 */
export function GoogleCalendarDialog({ currentCalendarId, onClose }: GoogleCalendarDialogProps) {
  const [calendars, setCalendars] = useState<CalendarSummary[]>([])
  const [selected, setSelected] = useState<string | null>(currentCalendarId)
  const [busy, setBusy] = useState(true)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)

  useEffect(() => {
    cancelled.current = false
    async function load() {
      try {
        const result = await call<{ calendars: CalendarSummary[] }>('/api/integrations/google-calendar/calendars')
        if (cancelled.current) return
        setCalendars(result.calendars)
        // Keep the saved calendar if it is still writable, else start on the primary one.
        setSelected((current) =>
          current && result.calendars.some((calendar) => calendar.id === current)
            ? current
            : (result.calendars.find((calendar) => calendar.primary)?.id ?? result.calendars[0]?.id ?? null)
        )
      } catch (e) {
        if (!cancelled.current) setError((e as Error).message)
      } finally {
        if (!cancelled.current) setBusy(false)
      }
    }
    void load()
    return () => {
      cancelled.current = true
    }
  }, [])

  function close() {
    cancelled.current = true
    onClose()
  }

  async function saveAndSync() {
    if (!selected) return
    setBusy(true)
    setError(null)
    try {
      await call('/api/integrations/google-calendar/calendar', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ calendarId: selected }),
      })
      setProgress('Sending to Google Calendar…')
      // Every block from today on, 50 writes a run, until nothing is left.
      for (;;) {
        if (cancelled.current) break
        const result = await call<{ remaining?: unknown; error?: string | null }>('/api/integrations/google-calendar/sync', {
          method: 'POST',
        })
        if (result.error) throw new Error(result.error)
        // A 204 (nothing connected to sync to) or any answer without a count: nothing more to ask for.
        if (typeof result.remaining !== 'number' || result.remaining === 0) break
        if (result.remaining > 0) {
          setProgress(`Sending to Google Calendar… ${result.remaining} left`)
        } else {
          // -1: another sync run holds the lock; give it a moment before asking again.
          setProgress('Sending to Google Calendar…')
          if (!cancelled.current) await new Promise((resolve) => setTimeout(resolve, LOCKED_RETRY_MS))
        }
      }
      if (!cancelled.current) close()
    } catch (e) {
      setError((e as Error).message)
      setProgress(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Choose a calendar</DialogTitle>
          <DialogDescription>
            Your plan blocks from today on become events in this calendar. Events you add there yourself are left alone.
          </DialogDescription>
        </DialogHeader>

        {calendars.length > 0 && (
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="sr-only">Calendar</legend>
            {calendars.map((calendar) => (
              <label key={calendar.id} className="flex items-center gap-3 rounded-xl border px-3 py-2 text-sm">
                <input
                  type="radio"
                  name="google-calendar"
                  value={calendar.id}
                  checked={selected === calendar.id}
                  onChange={() => setSelected(calendar.id)}
                />
                <span className="font-medium">{calendar.title}</span>
                {calendar.primary && <span className="text-muted-foreground">Primary</span>}
              </label>
            ))}
          </fieldset>
        )}
        {busy && calendars.length === 0 && !error && (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />
        )}
        {progress && <p className="text-sm text-muted-foreground">{progress}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" onClick={() => void saveAndSync()} disabled={busy || !selected}>
            {busy && calendars.length > 0 && <Loader2 className="size-4 animate-spin" />}
            Save and sync
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
