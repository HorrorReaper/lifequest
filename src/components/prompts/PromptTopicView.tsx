'use client'

import { useEffect, useRef, useState } from 'react'
import { PromptList } from '@/components/prompts/PromptChoices'
import { PromptDeck } from '@/components/prompts/PromptDeck'
import { Button } from '@/components/ui/button'
import { promptWritePath, type LibraryPrompt } from '@/lib/prompts/categories'
import { cn } from '@/lib/utils'

interface PromptTopicViewProps {
  /** Every prompt of the topic, in the library's order. */
  prompts: readonly LibraryPrompt[]
  /** The same prompts in the order the cards are dealt. */
  deck: readonly LibraryPrompt[]
}

/**
 * A topic's cards and the full list behind them: opened with a button on a
 * phone, always next to the cards on a desktop.
 */
export function PromptTopicView({ prompts, deck }: PromptTopicViewProps) {
  const [listOpen, setListOpen] = useState(false)
  const list = useRef<HTMLDivElement | null>(null)

  // The list opens below the fold, so bring it up: otherwise nothing seems to happen.
  useEffect(() => {
    if (listOpen) list.current?.scrollIntoView?.({ block: 'start' })
  }, [listOpen])

  return (
    // Clipped to the page's edges, so a card swiped away does not widen the page.
    <div className="-mx-4 overflow-x-clip px-4 lg:grid lg:grid-cols-[26rem_1fr] lg:items-start lg:gap-14">
      <div className="mx-auto max-w-[26rem] lg:sticky lg:top-8 lg:mx-0">
        <PromptDeck prompts={deck} />
        <div className="mt-3 text-center lg:hidden">
          <Button
            type="button"
            variant="link"
            aria-expanded={listOpen}
            aria-controls="all-prompts"
            onClick={() => setListOpen((open) => !open)}
          >
            {listOpen ? 'Hide the list' : `See all ${prompts.length}`}
          </Button>
        </div>
      </div>
      <div
        ref={list}
        id="all-prompts"
        className={cn('mt-3 scroll-mt-24 lg:mt-0 lg:block', !listOpen && 'hidden')}
      >
        <PromptList prompts={prompts} hrefFor={promptWritePath} />
      </div>
    </div>
  )
}
