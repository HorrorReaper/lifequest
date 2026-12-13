'use client'

import { useEffect } from 'react'
import { setNotionSyncEnabled } from '@/lib/integrations/notion/request-sync'

/** Turns the after-save Notion sync on for this session; renders nothing. */
export function NotionSyncFlag({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    setNotionSyncEnabled(enabled)
    return () => setNotionSyncEnabled(false)
  }, [enabled])
  return null
}
