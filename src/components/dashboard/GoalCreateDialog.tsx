'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { createGoal } from '@/lib/goals'
import type { Goal } from '@/lib/types'
import { GoalEditorDialog, type GoalEditorValue } from '@/components/dashboard/GoalEditorDialog'

interface GoalCreateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  onCreated?: (goal: Goal) => void
}

/**
 * Drops `?goal=new` (GOAL_FORM_HREF) once the form is done, and says whether
 * it was there. The null state is what makes Next.js take the new address
 * over: with `history.state` passed on, the router would keep `?goal=new` and
 * the next refresh would open the form again.
 */
function clearGoalParam(): boolean {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('goal')) return false
  url.searchParams.delete('goal')
  window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  return true
}

/** `GoalEditorDialog` with the saving: writes the goal and refreshes the page. */
export function GoalCreateDialog({ open, onOpenChange, userId, onCreated }: GoalCreateDialogProps) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close({ created }: { created: boolean }) {
    setError(null)
    // After a cancel too: the page has to learn that the request is over, or
    // following the same link again would change nothing and open nothing.
    const wasRequested = clearGoalParam()
    onOpenChange(false)
    if (created || wasRequested) router.refresh()
  }

  async function handleCreate(value: GoalEditorValue) {
    setCreating(true)
    setError(null)

    try {
      const goal = await createGoal(createClient(), userId, {
        title: value.title,
        why: value.why,
        category: value.category,
        target_date: value.targetDate || null,
      })
      onCreated?.(goal)
      close({ created: true })
    } catch (err) {
      console.error('Failed to create goal:', err)
      setError('Could not create this goal. Please try again.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <GoalEditorDialog
      open={open}
      busy={creating}
      error={error}
      onOpenChange={(next) => (next ? onOpenChange(true) : close({ created: false }))}
      onSubmit={handleCreate}
    />
  )
}
