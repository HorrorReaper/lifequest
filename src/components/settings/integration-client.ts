'use client'

import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'

/** What an integration card shows while it loads its status from `GET /api/integrations/<name>`. */
export type Load<View> =
  | { state: 'loading' }
  | { state: 'unavailable'; message: string }
  | { state: 'ready'; view: View }

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** JSON request to an integration route; throws the route's `error` text (or a generic one) on a non-2xx answer. */
export async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return body as T
}

/** Loads an integration's status view from `url`; `refresh` asks again. */
export function useIntegrationStatus<View>(url: string, unavailableMessage: string) {
  const [load, setLoad] = useState<Load<View>>({ state: 'loading' })

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(url, { cache: 'no-store' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setLoad({ state: 'unavailable', message: (body as { error?: string }).error ?? unavailableMessage })
        return
      }
      setLoad({ state: 'ready', view: body as View })
    } catch {
      setLoad({ state: 'unavailable', message: unavailableMessage })
    }
  }, [url, unavailableMessage])

  return { load, refresh }
}

interface DisconnectOptions {
  /** `DELETE` target, e.g. `/api/integrations/notion`. */
  url: string
  confirmMessage: string
  failureMessage: string
  /** Reloads the card's status; called after every attempt, failed or not. */
  refresh: () => Promise<void>
}

/**
 * Confirms, sends `DELETE`, then reloads the card and re-renders the (app)
 * layout, which switches the after-save sync off. A refused or failed request
 * sets `error` instead of throwing.
 */
export function useDisconnect({ url, confirmMessage, failureMessage, refresh }: DisconnectOptions) {
  const router = useRouter()
  const [disconnecting, setDisconnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function disconnect() {
    if (!window.confirm(confirmMessage)) return
    setDisconnecting(true)
    setError(null)
    try {
      const response = await fetch(url, { method: 'DELETE' })
      if (!response.ok) setError(failureMessage)
    } catch {
      setError(failureMessage)
    } finally {
      setDisconnecting(false)
      void refresh()
      router.refresh()
    }
  }

  return { disconnect, disconnecting, error }
}
