import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/**
 * A speech bubble for words a character says: a card-coloured box with a
 * tail on its right edge, near the bottom, pointing at whoever speaks (place
 * the speaker to its right). The hiker speaks through it in the dashboard
 * hero (the greeting) and in the ritual dialogs (`RitualGreetingScene`).
 *
 * Only a frame: the content, including any heading inside, keeps its own
 * semantics. The tail is decorative.
 */
export function SpeechBubble({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="speech-bubble"
      className={cn(
        'relative w-fit max-w-full rounded-2xl border bg-card px-3.5 py-2 text-card-foreground shadow-sm',
        className
      )}
      {...props}
    >
      {children}
      <span
        aria-hidden="true"
        className="absolute -right-[7px] bottom-4 size-3 rotate-45 rounded-[2px] border-t border-r bg-card"
      />
    </div>
  )
}
