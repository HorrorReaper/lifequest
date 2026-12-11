'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BookOpen, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { MAPPING_FIELDS, MAPPING_LABELS, type NotionConnectionView } from '@/lib/integrations/notion/types'
import { NotionConnectDialog, type NotionDialogStep } from './NotionConnectDialog'

type Load =
  | { state: 'loading' }
  | { state: 'unavailable'; message: string }
  | { state: 'ready'; view: NotionConnectionView }

function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** Admin-only Settings card: connect Notion and see how the sync is doing. */
export function NotionConnectionCard() {
  const router = useRouter()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [dialog, setDialog] = useState<NotionDialogStep | null>(null)
  const [disconnecting, setDisconnecting] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/integrations/notion', { cache: 'no-store' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setLoad({ state: 'unavailable', message: (body as { error?: string }).error ?? 'Notion is unavailable right now.' })
        return
      }
      setLoad({ state: 'ready', view: body as NotionConnectionView })
    } catch {
      setLoad({ state: 'unavailable', message: 'Notion is unavailable right now.' })
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function disconnect() {
    if (!window.confirm('Disconnect Notion? Pages already in Notion stay there.')) return
    setDisconnecting(true)
    try {
      await fetch('/api/integrations/notion', { method: 'DELETE' })
    } finally {
      setDisconnecting(false)
      void refresh()
      // Re-renders the (app) layout, which switches the after-save sync off.
      router.refresh()
    }
  }

  const view = load.state === 'ready' ? load.view : null
  const mapped = view
    ? MAPPING_FIELDS.filter((field) => view.mapping[field]).map((field) => MAPPING_LABELS[field])
    : []

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="size-4" aria-hidden="true" />
          Notion (experiment)
        </CardTitle>
        <CardDescription>Sends the answers you label as a win, idea or learning to a Notion database.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {load.state === 'loading' && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        {load.state === 'unavailable' && <p className="text-muted-foreground">{load.message}</p>}

        {view && (view.status === 'none' || view.status === 'setup') && (
          <Button type="button" onClick={() => setDialog(view.status === 'setup' ? 'database' : 'secret')}>
            {view.status === 'setup' ? 'Finish connecting' : 'Connect Notion'}
          </Button>
        )}

        {view && view.status === 'connected' && (
          <>
            <p className="font-medium">
              {view.workspaceName ?? 'Notion'} · {view.dataSourceTitle ?? 'Untitled'}
            </p>
            <p className="text-muted-foreground">
              Title{mapped.length > 0 ? `, ${mapped.join(', ')}` : ''} · {view.syncedCount} pages
              {view.lastSyncedAt ? ` · Last synced ${formatTime(view.lastSyncedAt)}` : ''}
            </p>
          </>
        )}

        {view?.lastError && (
          <p role="alert" className="text-destructive">
            {view.lastError}
          </p>
        )}

        {view && view.status === 'connected' && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setDialog('columns')}>
              Edit mapping
            </Button>
            <Button type="button" variant="ghost" onClick={() => void disconnect()} disabled={disconnecting}>
              Disconnect
            </Button>
          </div>
        )}

        {view && view.status === 'error' && (
          <Button type="button" onClick={() => setDialog('secret')}>
            Reconnect
          </Button>
        )}
      </CardContent>

      {view && dialog && (
        <NotionConnectDialog
          key={dialog}
          startAt={dialog}
          view={view}
          onClose={() => {
            setDialog(null)
            void refresh()
            // Re-renders the (app) layout, so the after-save sync follows the new status.
            router.refresh()
          }}
        />
      )}
    </Card>
  )
}
