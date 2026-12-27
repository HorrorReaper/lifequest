'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { FocusAreaPicker } from '@/components/personalization/FocusAreaPicker'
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
import { focusAreaLabels, MAX_FOCUS_AREAS, type FocusAreaId } from '@/lib/focus-areas'
import { saveFocusAreas } from '@/lib/personalization'
import { createClient } from '@/lib/supabase/client'

interface FocusAreasCardProps {
  userId: string
  initial: FocusAreaId[]
}

/** The answer to "What do you want help with?", shown and changed in Settings. */
export function FocusAreasCard({ userId, initial }: FocusAreasCardProps) {
  const [supabase] = useState(() => createClient())
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState<FocusAreaId[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      await saveFocusAreas(supabase, userId, draft)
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
            {focusAreaLabels(saved).map((label) => (
              <li key={label} className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium">
                {label}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing chosen yet.</p>
        )}
        <Button type="button" variant="outline" className="shrink-0" onClick={() => setDraft(saved)}>
          {saved.length > 0 ? 'Change' : 'Choose'}
        </Button>
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) close() }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>What do you want help with?</DialogTitle>
            <DialogDescription>
              Pick up to {MAX_FOCUS_AREAS}, or none to delete your answer.
            </DialogDescription>
          </DialogHeader>
          <FocusAreaPicker value={draft ?? []} onChange={setDraft} disabled={saving} />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
