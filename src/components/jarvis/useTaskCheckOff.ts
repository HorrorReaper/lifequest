'use client'

import { useCallback, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { completeTaskWithReward, toggleTask } from '@/lib/tasks'
import type { JarvisTask } from '@/lib/jarvis/data'

const UNDO_MS = 5000

export function useTaskCheckOff(userId: string) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [doneIds, setDoneIds] = useState<ReadonlySet<string>>(new Set())

  const setDone = useCallback((id: string, done: boolean) => {
    setDoneIds((current) => {
      const next = new Set(current)
      if (done) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const undo = useCallback(
    async (task: JarvisTask) => {
      try {
        // Reopening keeps the XP: completeTaskWithReward never pays twice.
        await toggleTask(supabase, task.id, false)
        setDone(task.id, false)
        router.refresh()
      } catch {
        toast.error('Rückgängig hat nicht geklappt.')
      }
    },
    [router, setDone, supabase],
  )

  const check = useCallback(
    async (task: JarvisTask) => {
      setDone(task.id, true)
      try {
        const result = await completeTaskWithReward(supabase, userId, { id: task.id, title: task.title })
        const xp = result.awarded ? result.newTotal - result.previousTotal : 0
        toast(xp > 0 ? `Erledigt · +${xp} XP` : 'Erledigt', {
          duration: UNDO_MS,
          action: { label: 'Rückgängig', onClick: () => void undo(task) },
        })
        router.refresh()
      } catch {
        setDone(task.id, false)
        toast.error('Aufgabe konnte nicht gespeichert werden.')
      }
    },
    [router, setDone, supabase, undo, userId],
  )

  return { isDone: (id: string) => doneIds.has(id), check }
}
