'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  usePromptDismissal,
  usePromptHeldBack,
  type PromptCopy,
} from '@/components/dashboard/prompt-dismissal'
import { RitualGreetingScene } from '@/components/dashboard/RitualGreetingScene'
import type { AvatarSlot } from '@/lib/avatar'
import { ritualDismissKey } from '@/lib/rituals'

interface DailyPlanPromptProps {
  /** The user's local date key (YYYY-MM-DD), so the dismissal resets every day. */
  today: string
  planCommitted: boolean
  copy: PromptCopy
  /** What the hiker who says hello wears; the starter outfit when left out. */
  equippedItems?: Record<AvatarSlot, string | null>
  /**
   * The dismissal key of a weekly prompt that takes precedence today, or
   * null. See usePromptHeldBack.
   */
  heldBackBy?: string | null
  /**
   * When set, the dialog is a preview: it opens regardless of window, entry
   * and dismissal, and closing calls this instead of remembering a
   * dismissal. Used by the admin rituals hub to show what the prompt will
   * look like; nothing on the dashboard passes it.
   */
  onPreviewClose?: () => void
}

export function DailyPlanPrompt({
  today,
  planCommitted,
  copy,
  equippedItems,
  heldBackBy = null,
  onPreviewClose,
}: DailyPlanPromptProps) {
  const { dismissed, dismiss } = usePromptDismissal(ritualDismissKey('daily_plan', today))
  const heldBack = usePromptHeldBack(heldBackBy)

  // Preview mode is "an admin is looking at this", so it must not touch the
  // dismissal the real prompt reads -- closing here calls the handler
  // instead, and the call to action goes nowhere.
  const preview = onPreviewClose !== undefined
  function close() {
    if (onPreviewClose) onPreviewClose()
    else dismiss()
  }

  const open = preview || (!planCommitted && !dismissed && !heldBack)

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close() }}>
      {/* No corner X: the scene fills the top, and "Not now" (or Escape)
          closes the dialog. */}
      <DialogContent showCloseButton={false} className="overflow-hidden shadow-2xl sm:max-w-sm">
        <DialogHeader className="relative">
          {/* The hiker waves at sunrise and says the title. */}
          <RitualGreetingScene time="morning" equippedItems={equippedItems}>
            <DialogTitle className="text-lg leading-snug font-semibold">{copy.title}</DialogTitle>
          </RitualGreetingScene>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="relative">
          <Button variant="ghost" onClick={close}>
            Not now
          </Button>
          <Button asChild onClick={close} className="group">
            <Link href="/plan" onClick={(event) => { if (preview) event.preventDefault() }}>
              {copy.ctaLabel}
              <ArrowRight className="ml-1 size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
