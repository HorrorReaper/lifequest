import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { IconTile } from '@/components/ui/icon-tile'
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
    'flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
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
    <button type="button" onClick={onClick} className={classes}>
      {children}
    </button>
  )
}

/** The library's topics, each leading to its prompts. */
export function PromptCategoryList({
  className,
  hrefFor,
  onChoose,
}: { className?: string } & Choose<PromptCategory>) {
  return (
    <ul role="list" className={cn('grid gap-3', className)}>
      {PROMPT_CATEGORIES.map((category) => (
        <li key={category.id}>
          <Choice href={hrefFor?.(category)} onClick={() => onChoose?.(category)} className="h-full">
            <IconTile>{category.emoji}</IconTile>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{category.title}</span>
              <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
                {category.description}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Choice>
        </li>
      ))}
    </ul>
  )
}

/** The prompts of one topic. */
export function PromptList({
  prompts,
  hrefFor,
  onChoose,
}: { prompts: readonly LibraryPrompt[] } & Choose<LibraryPrompt>) {
  return (
    <ul role="list" className="grid gap-2.5">
      {prompts.map((prompt) => (
        <li key={prompt.id}>
          <Choice href={hrefFor?.(prompt)} onClick={() => onChoose?.(prompt)}>
            <span className="min-w-0 flex-1 text-base leading-snug font-medium">{prompt.text}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Choice>
        </li>
      ))}
    </ul>
  )
}
