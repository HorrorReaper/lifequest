import type { ReactNode } from 'react'
import Link from 'next/link'
import { promptDisplay } from '@/components/prompts/display-font'
import { sceneInk, TopicScene } from '@/components/prompts/TopicScene'
import { PROMPT_CATEGORIES, type LibraryPrompt, type PromptCategory } from '@/lib/prompts/categories'
import { cn } from '@/lib/utils'

/** Either a link (the library's pages) or a button (the picker in a journal entry). */
type Choose<T> =
  | { hrefFor: (item: T) => string; onChoose?: never }
  | { hrefFor?: never; onChoose: (item: T) => void }

function Choice({
  href,
  onClick,
  className,
  children,
}: {
  href?: string
  onClick: () => void
  className?: string
  children: ReactNode
}) {
  const classes = cn(
    'text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60',
    className
  )
  if (href) {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} className={cn('cursor-pointer', classes)}>
      {children}
    </button>
  )
}

/** The topics that get a wide tile, so the grid has a rhythm and no gaps. */
const WIDE = new Set<PromptCategory['id']>(['stress', 'focus'])

/**
 * The library's topics as tiles, each with its landscape: two columns, four
 * from the desktop width unless `compact` (the picker's dialog).
 */
export function PromptTopicGrid({
  compact = false,
  className,
  hrefFor,
  onChoose,
}: { compact?: boolean; className?: string } & Choose<PromptCategory>) {
  return (
    <ul
      role="list"
      className={cn('grid grid-cols-2 gap-2.5', !compact && 'sm:gap-4 lg:grid-cols-4', className)}
    >
      {PROMPT_CATEGORIES.map((category) => {
        const wide = WIDE.has(category.id)
        return (
          <li key={category.id} className={cn(wide && 'col-span-2', wide && compact && 'sm:col-span-1')}>
            <Choice
              href={hrefFor?.(category)}
              onClick={() => onChoose?.(category)}
              className={cn(
                'group relative isolate flex w-full items-start overflow-hidden rounded-2xl leading-tight text-balance',
                promptDisplay,
                sceneInk(category.id),
                compact
                  ? 'h-32 p-3 text-[0.95rem]'
                  : 'h-40 p-3.5 text-base min-[380px]:text-lg sm:h-52 sm:p-5 sm:text-xl',
                wide && !compact && 'text-xl min-[380px]:text-xl sm:text-2xl'
              )}
            >
              <TopicScene
                topic={category.id}
                className="transition-transform duration-500 group-hover:scale-[1.04]"
              />
              {category.title}
            </Choice>
          </li>
        )
      })}
    </ul>
  )
}

/** The prompts of one topic, numbered like lines in a notebook. */
export function PromptList({
  prompts,
  className,
  hrefFor,
  onChoose,
}: { prompts: readonly LibraryPrompt[]; className?: string } & Partial<Choose<LibraryPrompt>>) {
  const line = 'grid w-full grid-cols-[2rem_1fr] py-4 text-base leading-snug'
  return (
    <ol role="list" className={cn('divide-y divide-border border-y border-border', className)}>
      {prompts.map((prompt, index) => {
        const content = (
          <>
            <span aria-hidden="true" className={cn(promptDisplay, 'text-primary tabular-nums')}>
              {index + 1}
            </span>
            <span className="text-pretty">{prompt.text}</span>
          </>
        )
        return (
          <li key={prompt.id}>
            {hrefFor || onChoose ? (
              <Choice
                href={hrefFor?.(prompt)}
                onClick={() => onChoose?.(prompt)}
                className={cn(line, 'rounded-md transition-colors hover:bg-primary/5 hover:text-primary')}
              >
                {content}
              </Choice>
            ) : (
              <div className={cn(line, 'text-lg')}>{content}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
