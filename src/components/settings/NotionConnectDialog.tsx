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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  EMPTY_MAPPING,
  MAPPING_FIELDS,
  MAPPING_LABELS,
  MAPPING_PROPERTY_TYPE,
  type NotionConnectionView,
  type NotionDataSource,
  type NotionMapping,
  type NotionProperty,
} from '@/lib/integrations/notion/types'

export type NotionDialogStep = 'secret' | 'database' | 'columns'

interface NotionConnectDialogProps {
  startAt: NotionDialogStep
  view: NotionConnectionView
  /** Closed by the user or after the sync finished; the card reloads its status. */
  onClose: () => void
}

/** How long to wait before asking again when another sync run holds the lock. */
const LOCKED_RETRY_MS = 3000

const SELECT_CLASS =
  'flex h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return body as T
}

/** For a database without a saved mapping: a column of the right kind whose name matches the field, case-insensitively. */
function guessMapping(properties: NotionProperty[]): NotionMapping {
  const mapping = { ...EMPTY_MAPPING }
  for (const field of MAPPING_FIELDS) {
    const named = properties.find(
      (property) =>
        property.type === MAPPING_PROPERTY_TYPE[field] &&
        property.name.trim().toLowerCase() === MAPPING_LABELS[field].toLowerCase()
    )
    mapping[field] = named?.id ?? null
  }
  return mapping
}

/**
 * For the saved database: the saved mapping as it is, so a field set to
 * "Don't send" stays that way. Only a column that is gone or changed type is
 * dropped.
 */
function keepMapping(properties: NotionProperty[], saved: NotionMapping): NotionMapping {
  const mapping = { ...EMPTY_MAPPING }
  for (const field of MAPPING_FIELDS) {
    const fits = properties.some((property) => property.id === saved[field] && property.type === MAPPING_PROPERTY_TYPE[field])
    mapping[field] = fits ? saved[field] : null
  }
  return mapping
}

/**
 * Mounted only while open (the card renders it with `key={startAt}`), so every
 * opening starts from fresh state; state is set in effects only after an
 * await (react-hooks/set-state-in-effect).
 */
export function NotionConnectDialog({ startAt, view, onClose }: NotionConnectDialogProps) {
  const loadsOnOpen = startAt === 'database' || (startAt === 'columns' && Boolean(view.dataSourceId))
  const [step, setStep] = useState<NotionDialogStep>(startAt)
  const [secret, setSecret] = useState('')
  const [dataSources, setDataSources] = useState<NotionDataSource[]>([])
  const [dataSourceId, setDataSourceId] = useState<string | null>(view.dataSourceId)
  const [properties, setProperties] = useState<NotionProperty[]>([])
  const [mapping, setMapping] = useState<NotionMapping>(view.mapping)
  const [busy, setBusy] = useState(loadsOnOpen)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)

  // Opening at a later step loads what that step shows.
  useEffect(() => {
    cancelled.current = false
    async function loadOnOpen() {
      try {
        if (startAt === 'database') {
          const result = await call<{ dataSources: NotionDataSource[] }>('/api/integrations/notion/data-sources/list')
          if (!cancelled.current) setDataSources(result.dataSources)
        } else if (startAt === 'columns' && view.dataSourceId) {
          const result = await call<{ properties: NotionProperty[] }>(`/api/integrations/notion/data-sources/${view.dataSourceId}`)
          if (!cancelled.current) {
            setProperties(result.properties)
            setMapping(keepMapping(result.properties, view.mapping))
          }
        }
      } catch (e) {
        if (!cancelled.current) setError((e as Error).message)
      } finally {
        if (!cancelled.current) setBusy(false)
      }
    }
    if (loadsOnOpen) void loadOnOpen()
    return () => {
      cancelled.current = true
    }
  }, [startAt, view, loadsOnOpen])

  function close() {
    cancelled.current = true
    onClose()
  }

  async function loadColumns(id: string) {
    setDataSourceId(id)
    setBusy(true)
    setError(null)
    try {
      const result = await call<{ properties: NotionProperty[] }>(`/api/integrations/notion/data-sources/${id}`)
      setProperties(result.properties)
      // A mapping is saved only together with its database, so the saved one is kept as is.
      setMapping(id === view.dataSourceId ? keepMapping(result.properties, view.mapping) : guessMapping(result.properties))
      setStep('columns')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function loadDataSources() {
    setBusy(true)
    setError(null)
    try {
      const result = await call<{ dataSources: NotionDataSource[] }>('/api/integrations/notion/data-sources/list')
      setDataSources(result.dataSources)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function checkSecret() {
    setBusy(true)
    setError(null)
    try {
      const result = await call<{ dataSources: NotionDataSource[] }>('/api/integrations/notion/connect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret }),
      })
      setSecret('')
      setDataSources(result.dataSources)
      setStep('database')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function saveAndSync() {
    if (!dataSourceId) return
    setBusy(true)
    setError(null)
    try {
      await call('/api/integrations/notion/mapping', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dataSourceId, mapping }),
      })
      setProgress('Sending to Notion…')
      // Everything labelled so far, 25 pages a run, until nothing is left.
      for (;;) {
        if (cancelled.current) break
        const result = await call<{ remaining?: unknown; error?: string | null }>('/api/integrations/notion/sync', {
          method: 'POST',
        })
        if (result.error) throw new Error(result.error)
        // A 204 (nothing connected to sync to) or any answer without a count: nothing more to ask for.
        if (typeof result.remaining !== 'number' || result.remaining === 0) break
        if (result.remaining > 0) {
          setProgress(`Sending to Notion… ${result.remaining} left`)
        } else {
          // -1: another sync run holds the lock; give it a moment before asking again.
          setProgress('Sending to Notion…')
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

  const titleColumn = properties.find((property) => property.type === 'title')?.name ?? 'the title column'

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {step === 'secret' ? 'Connect Notion' : step === 'database' ? 'Pick a database' : 'Match the columns'}
          </DialogTitle>
          <DialogDescription>
            {step === 'secret'
              ? 'LifeQuest sends your wins, ideas and learnings to a Notion database you choose.'
              : step === 'database'
                ? 'The databases you shared with your integration.'
                : 'Choose where each detail goes. Columns need the right kind to be listed.'}
          </DialogDescription>
        </DialogHeader>

        {step === 'secret' && (
          <div className="space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>
                Create an internal integration at{' '}
                <a href="https://www.notion.so/my-integrations" target="_blank" rel="noreferrer" className="underline">
                  notion.so/my-integrations
                </a>
                .
              </li>
              <li>Copy its secret.</li>
              <li>In Notion, open your database, then ••• › Connections, and add the integration.</li>
            </ol>
            <div className="space-y-2">
              <Label htmlFor="notion-secret">Integration secret</Label>
              <Input
                id="notion-secret"
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
                disabled={busy}
              />
            </div>
          </div>
        )}

        {step === 'database' && (
          <div className="space-y-2">
            {dataSources.length === 0 && !busy ? (
              <p className="text-sm text-muted-foreground">
                Share a database with your integration in Notion, then try again.
              </p>
            ) : (
              dataSources.map((source) => (
                <Button
                  key={source.id}
                  type="button"
                  variant={source.id === dataSourceId ? 'default' : 'outline'}
                  className="w-full justify-start"
                  disabled={busy}
                  onClick={() => void loadColumns(source.id)}
                >
                  {source.title}
                </Button>
              ))
            )}
          </div>
        )}

        {step === 'columns' && (
          <div className="space-y-4">
            {MAPPING_FIELDS.map((field) => {
              const id = `notion-map-${field}`
              const options = properties.filter((property) => property.type === MAPPING_PROPERTY_TYPE[field])
              return (
                <div key={field} className="space-y-2">
                  <Label htmlFor={id}>{MAPPING_LABELS[field]}</Label>
                  <select
                    id={id}
                    className={SELECT_CLASS}
                    value={mapping[field] ?? ''}
                    disabled={busy}
                    onChange={(event) => setMapping({ ...mapping, [field]: event.target.value || null })}
                  >
                    <option value="">Don&apos;t send</option>
                    {options.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.name}
                      </option>
                    ))}
                  </select>
                </div>
              )
            })}
            <p className="text-sm text-muted-foreground">
              The title goes to “{titleColumn}” and the full answer into the page.
            </p>
          </div>
        )}

        {progress && (
          <p role="status" className="text-sm text-muted-foreground">
            {progress}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          {step === 'secret' && (
            <Button type="button" onClick={() => void checkSecret()} disabled={busy || secret.trim().length === 0}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Check
            </Button>
          )}
          {step === 'database' && (
            <Button type="button" variant="outline" onClick={() => void loadDataSources()} disabled={busy}>
              Refresh
            </Button>
          )}
          {step === 'columns' && (
            <>
              <Button type="button" variant="ghost" onClick={() => { setStep('database'); void loadDataSources() }} disabled={busy}>
                Other database
              </Button>
              <Button
                type="button"
                onClick={() => void saveAndSync()}
                disabled={busy || !dataSourceId || properties.length === 0}
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                Save and sync
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
