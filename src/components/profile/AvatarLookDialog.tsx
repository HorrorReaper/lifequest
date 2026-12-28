'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { AvatarFigure } from '@/components/profile/AvatarFigure'
import { AvatarLookPicker } from '@/components/profile/AvatarLookPicker'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { EquippedItems } from '@/lib/avatar'
import { parseAvatarLook, type AvatarLook } from '@/lib/avatar-look'

interface AvatarLookDialogProps {
  equippedItems: EquippedItems
  /** Stores the look; throws when that fails. */
  onSave: (look: AvatarLook) => Promise<void>
  disabled?: boolean
}

/** The button on the profile that changes the avatar's look, and its dialog. */
export function AvatarLookDialog({ equippedItems, onSave, disabled = false }: AvatarLookDialogProps) {
  const [draft, setDraft] = useState<AvatarLook | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const look = draft ?? parseAvatarLook(equippedItems.look)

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
      await onSave(draft)
      setDraft(null)
    } catch (saveError) {
      console.error('Could not save the avatar look:', saveError)
      setError('Your changes were not saved. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={disabled}
        onClick={() => setDraft(parseAvatarLook(equippedItems.look))}
      >
        Change look
      </Button>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) close() }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change your look</DialogTitle>
            <DialogDescription>
              {equippedItems.hat ? 'Shown without your hat, so you can see the hair.' : 'It’s free, change it as often as you like.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-center rounded-2xl bg-muted/40 pt-4 pb-3">
            <AvatarFigure
              equippedItems={{ ...equippedItems, hat: null, look }}
              pose="greet"
              decorative
              className="h-28 w-auto text-primary"
            />
          </div>
          <AvatarLookPicker value={look} onChange={setDraft} disabled={saving} />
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
    </>
  )
}
