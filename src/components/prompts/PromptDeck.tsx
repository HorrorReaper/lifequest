'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { promptDisplay } from '@/components/prompts/display-font'
import { sceneInk, TopicScene } from '@/components/prompts/TopicScene'
import { Button, buttonVariants } from '@/components/ui/button'
import { promptWritePath, type LibraryPrompt } from '@/lib/prompts/categories'
import { cn } from '@/lib/utils'

/** How far a card has to be dragged sideways to be put away, in pixels. */
const SWIPE = 70

const CARD = 'absolute inset-0 isolate overflow-hidden rounded-3xl'

/**
 * One topic's prompts as a stack of cards: one question at a time, to write
 * about or to put aside with the button or a swipe. Starts over after the
 * last card. `prompts` come in the order they are dealt.
 */
export function PromptDeck({ prompts }: { prompts: readonly LibraryPrompt[] }) {
  const [dealt, setDealt] = useState(0)
  /** The way the last card left: -1 to the left, 1 to the right. */
  const [side, setSide] = useState(-1)
  const reduced = useReducedMotion()
  const prompt = prompts[dealt % prompts.length]
  const topic = prompt.category

  function next(to: number) {
    setSide(to)
    setDealt((count) => count + 1)
  }

  return (
    <div>
      {/* As tall as leaves both buttons above the navigation on a phone. */}
      <div className="relative h-[clamp(18.25rem,calc(100svh-27.75rem),27rem)]">
        <div
          aria-hidden="true"
          className={cn(CARD, 'origin-bottom translate-y-[22px] scale-x-[.9] brightness-[.76]')}
        >
          <TopicScene topic={topic} fit="ground" />
        </div>
        <div
          aria-hidden="true"
          className={cn(CARD, 'origin-bottom translate-y-[11px] scale-x-[.95] brightness-[.88]')}
        >
          <TopicScene topic={topic} fit="ground" />
        </div>

        <div aria-live="polite">
          <AnimatePresence initial={false} custom={side}>
            <motion.div
              key={dealt}
              custom={side}
              variants={{
                away: (to: number) =>
                  reduced
                    ? { opacity: 0, transition: { duration: 0 } }
                    : {
                        x: `${to * 120}%`,
                        rotate: to * 12,
                        opacity: 0,
                        zIndex: 1,
                        transition: {
                          duration: 0.35,
                          ease: 'easeIn',
                          opacity: { delay: 0.2, duration: 0.15 },
                        },
                      },
              }}
              exit="away"
              drag="x"
              dragSnapToOrigin
              dragElastic={0.6}
              dragConstraints={{ left: 0, right: 0 }}
              onDragEnd={(_, { offset }) => {
                if (Math.abs(offset.x) > SWIPE) next(Math.sign(offset.x))
              }}
              className={cn(CARD, 'cursor-grab touch-pan-y p-6 select-none active:cursor-grabbing', sceneInk(topic))}
            >
              <TopicScene topic={topic} fit="ground" />
              <p
                className={cn(
                  promptDisplay,
                  'text-pretty',
                  prompt.text.length > 80
                    ? 'text-[1.35rem] leading-[1.25] sm:text-2xl'
                    : 'text-[1.6rem] leading-[1.2] sm:text-[1.8rem]'
                )}
              >
                {prompt.text}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-[1fr_1.35fr] gap-2.5">
        <Button
          type="button"
          variant="secondary"
          className="h-12 rounded-xl text-[0.95rem] sm:h-12"
          onClick={() => next(-1)}
        >
          Another one
        </Button>
        <Link
          href={promptWritePath(prompt)}
          className={buttonVariants({ className: 'h-12 rounded-xl text-[0.95rem] sm:h-12' })}
        >
          Write about this
        </Link>
      </div>
    </div>
  )
}
