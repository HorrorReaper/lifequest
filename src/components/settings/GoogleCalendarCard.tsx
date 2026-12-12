'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, Loader2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CONNECT_REASON_MESSAGES, type CalendarConnectionView, type ConnectReason } from '@/lib/integrations/google-calendar/types'
import { GoogleCalendarDialog } from './GoogleCalendarDialog'

/** A full page navigation, not fetch: the server redirects to Google. */
const CONNECT_URL = '/api/integrations/google-calendar/connect'

type Load =
  | { state: 'loading' }
  | { state: 'unavailable'; message: string }
  | { state: 'ready'; view: CalendarConnectionView }

function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** What the callback put on the address: `?google-calendar=connected` or `=error&reason=<code>`. */
function returnFromGoogle(): { connected: boolean; message: string | null } | null {
  const params = new URLSearchParams(window.location.search)
  const outcome = params.get('google-calendar')
  if (!outcome) return null
  if (outcome === 'connected') return { connected: true, message: null }
  const reason = params.get('reason') ?? ''
  const message = Object.hasOwn(CONNECT_REASON_MESSAGES, reason)
    ? CONNECT_REASON_MESSAGES[reason as ConnectReason]
    : CONNECT_REASON_MESSAGES.failed
  return { connected: false, message }
}

/** Admin-only Settings card: connect Google Calendar and see how the sync is doing. */
export function GoogleCalendarCard() {
  const router = useRouter()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [notice, setNotice] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const started = useRef(false)

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/integrations/google-calendar', { cache: 'no-store' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setLoad({ state: 'unavailable', message: (body as { error?: string }).error ?? 'Google Calendar is unavailable right now.' })
        return
      }
      setLoad({ state: 'ready', view: body as CalendarConnectionView })
    } catch {
      setLoad({ state: 'unavailable', message: 'Google Calendar is unavailable right now.' })
    }
  }, [])

  // Once per mount: load the status and handle a return from Google.
  useEffect(() => {
    if (started.current) return
    started.current = true
    const returned = returnFromGoogle()
    if (returned) router.replace('/settings', { scroll: false })
    void refresh().then(() => {
      if (returned?.message) setNotice(returned.message)
      if (returned?.connected) setPicking(true)
    })
  }, [refresh, router])

  async function disconnect() {
    if (!window.confirm('Disconnect Google Calendar? Events already in your calendar stay there.')) return
    setDisconnecting(true)
    try {
      await fetch('/api/integrations/google-calendar', { method: 'DELETE' })
    } finally {
      setDisconnecting(false)
      void refresh()
      // Re-renders the (app) layout, which switches the after-save sync off.
      router.refresh()
    }
  }

  const view = load.state === 'ready' ? load.view : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4" aria-hidden="true" />
          Google Calendar (experiment)
        </CardTitle>
        <CardDescription>Keeps the blocks of your plan from today on as events in a calendar you choose.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {load.state === 'loading' && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        {load.state === 'unavailable' && <p className="text-muted-foreground">{load.message}</p>}

        {notice && (
          <p role="alert" className="text-destructive">
            {notice}
          </p>
        )}

        {view?.status === 'none' && (
          <a href={CONNECT_URL} className={buttonVariants()}>
            Connect Google Calendar
          </a>
        )}

        {view?.status === 'setup' && (
          <Button type="button" onClick={() => setPicking(true)}>
            Choose a calendar
          </Button>
        )}

        {view?.status === 'connected' && (
          <>
            <p className="font-medium">{view.calendarTitle ?? 'Google Calendar'}</p>
            <p className="text-muted-foreground">
              {view.syncedCount} blocks
              {view.lastSyncedAt ? ` · Last synced ${formatTime(view.lastSyncedAt)}` : ''}
            </p>
          </>
        )}

        {view?.lastError && (
          <p role="alert" className="text-destructive">
            {view.lastError}
          </p>
        )}

        {view && (view.status === 'connected' || view.status === 'error') && (
          <div className="flex flex-wrap gap-2">
            {view.status === 'connected' ? (
              <Button type="button" variant="outline" onClick={() => setPicking(true)}>
                Change calendar
              </Button>
            ) : (
              <a href={CONNECT_URL} className={buttonVariants()}>
                Reconnect
              </a>
            )}
            <Button type="button" variant="ghost" onClick={() => void disconnect()} disabled={disconnecting}>
              Disconnect
            </Button>
          </div>
        )}
      </CardContent>

      {view && picking && (
        <GoogleCalendarDialog
          currentCalendarId={view.calendarId}
          onClose={() => {
            setPicking(false)
            void refresh()
            // Re-renders the (app) layout, so the after-save sync follows the new status.
            router.refresh()
          }}
        />
      )}
    </Card>
  )
}
