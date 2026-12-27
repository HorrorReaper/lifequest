'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { FocusAreaPicker } from '@/components/personalization/FocusAreaPicker'
import { FocusOptionPicker } from '@/components/personalization/FocusOptionPicker'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { focusAreaOf, MAX_FOCUS_AREAS, type FocusAnswer } from '@/lib/focus-areas'
import { saveFocusAnswers } from '@/lib/personalization'
import { createClient } from '@/lib/supabase/client'

interface FocusAreasCardProps {
  userId: string
  initial: FocusAnswer[]
}

/**
 * The answer to "What do you want help with?", shown and changed in Settings.
 * The dialog asks the same as onboarding: the areas, then one question each.
 */
export function FocusAreasCard({ userId, initial }: FocusAreasCardProps) {
  const [supabase] = useState(() => createClient())
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState<FocusAnswer[] | null>(null)
  // 0 is the choice of areas, 1 the first area's question, and so on.
  const [page, setPage] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const answers = draft ?? []
  const asked = page > 0 ? answers[page - 1] : undefined

  function open() {
    setPage(0)
    setDraft(saved)
  }

  function close() {
    if (saving) return
    setDraft(null)
    setError(null)
  }

  async function save() {
    if (!draft || saving) return
    setSaving(true)
    setError(null)
    try {
      await saveFocusAnswers(supabase, userId, draft)
      setSaved(draft)
      setDraft(null)
    } catch (saveError) {
      console.error('Could not save focus areas:', saveError)
      setError('Your choice was not saved. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="border-border/50">
      <CardHeader>
        <CardTitle>What you want help with</CardTitle>
        <CardDescription>
          LifeQuest uses this to suggest habits that fit you.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4">
        {saved.length > 0 ? (
          <ul className="flex min-w-0 flex-wrap gap-2">
            {saved.map(({ area }) => (
              <li key={area} className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium">
                {focusAreaOf(area).label}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing chosen yet.</p>
        )}
        <Button type="button" variant="outline" className="shrink-0" onClick={open}>
          {saved.length > 0 ? 'Change' : 'Choose'}
        </Button>
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) close() }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{asked ? focusAreaOf(asked.area).question : 'What do you want help with?'}</DialogTitle>
            <DialogDescription>
              {asked
                ? `${focusAreaOf(asked.area).label}. Pick all that fit.`
                : `Pick up to ${MAX_FOCUS_AREAS}, or none to delete your answer.`}
            </DialogDescription>
          </DialogHeader>
          {asked ? (
            <FocusOptionPicker area={asked.area} value={answers} onChange={setDraft} disabled={saving} />
          ) : (
            <FocusAreaPicker value={answers} onChange={setDraft} disabled={saving} />
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => (asked ? setPage(page - 1) : close())}
              disabled={saving}
            >
              {asked ? 'Back' : 'Cancel'}
            </Button>
            {page < answers.length ? (
              <Button key="next" type="button" onClick={() => setPage(page + 1)}>
                Next
              </Button>
            ) : (
              <Button key="save" type="button" onClick={() => void save()} disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {saving ? 'Saving…' : 'Save'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
