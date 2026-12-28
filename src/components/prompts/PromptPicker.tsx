'use client'

import { useRef, useState } from 'react'
import { ArrowLeft, Lightbulb } from 'lucide-react'
import { promptDisplay } from '@/components/prompts/display-font'
import { PromptList, PromptTopicGrid } from '@/components/prompts/PromptChoices'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { LibraryPrompt, PromptCategory } from '@/lib/prompts/categories'
import { cn } from '@/lib/utils'

interface PromptPickerProps {
  /** Called with the chosen prompt; the dialog closes by itself. */
  onPick: (prompt: string) => void
  /** Where to write on once a prompt was picked. */
  writingField?: () => HTMLTextAreaElement | null | undefined
}

/**
 * "Need a prompt?": the prompt library in a dialog, for someone who is
 * already writing. Topic first, then its prompts. The texts are loaded when
 * the dialog opens, so an entry that needs no prompt does not carry them.
 */
export function PromptPicker({ onPick, writingField }: PromptPickerProps) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState<PromptCategory | null>(null)
  const [library, setLibrary] = useState<typeof import('@/lib/prompts/library') | null>(null)
  const [failed, setFailed] = useState(false)
  const picked = useRef(false)
  const scroller = useRef<HTMLDivElement | null>(null)

  function load() {
    setFailed(false)
    import('@/lib/prompts/library').then(setLibrary, () => setFailed(true))
  }

  function start() {
    picked.current = false
    setCategory(null)
    setOpen(true)
    if (!library) load()
  }

  function show(next: PromptCategory | null) {
    setCategory(next)
    scroller.current?.scrollTo?.({ top: 0 })
  }

  function pick(prompt: LibraryPrompt) {
    picked.current = true
    onPick(prompt.text)
    setOpen(false)
  }

  /** After a pick the cursor belongs under the prompt, not on the button. */
  function focusAfterClose() {
    const field = picked.current ? writingField?.() : null
    if (!field) return true
    field.setSelectionRange(field.value.length, field.value.length)
    return field
  }

  return (
    <>
      <Button type="button" variant="outline" className="h-10 rounded-full" onClick={start}>
        <Lightbulb className="size-4" aria-hidden="true" />
        Need a prompt?
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          finalFocus={focusAfterClose}
          className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col sm:max-w-lg"
        >
          <DialogHeader className="pr-10">
            {category && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2 self-start"
                onClick={() => show(null)}
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                All topics
              </Button>
            )}
            <DialogTitle className={cn(promptDisplay, 'text-xl')}>{category?.title ?? 'Need a prompt?'}</DialogTitle>
            <DialogDescription>
              {category
                ? 'Tap a prompt to add it to your entry.'
                : 'Pick a topic to write about.'}
            </DialogDescription>
          </DialogHeader>

          <div ref={scroller} className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 pb-1">
            {!category ? (
              <PromptTopicGrid compact onChoose={show} />
            ) : library ? (
              <PromptList prompts={library.promptsIn(category.id)} onChoose={pick} />
            ) : failed ? (
              <div role="alert" className="space-y-3 py-6 text-center">
                <p>The prompts could not be loaded. Check your connection and try again.</p>
                <Button type="button" variant="outline" onClick={load}>
                  Try again
                </Button>
              </div>
            ) : (
              <p role="status" className="py-6 text-center text-muted-foreground">
                Loading prompts…
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
