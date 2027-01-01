import * as React from "react"
import { Search } from "lucide-react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

interface SearchInputProps extends React.ComponentProps<typeof Input> {
  /** Classes for the box around the field and its icon. */
  wrapperClassName?: string
}

/**
 * A text field with the magnifier inside it.
 *
 * `Input` sets its own side padding again from `sm` up (`sm:px-2.5`), so a
 * plain `pl-9` on it only holds on phones and the icon ends up on top of the
 * text everywhere else. The padding for both widths lives here, once.
 */
export function SearchInput({ className, wrapperClassName, ...props }: SearchInputProps) {
  return (
    <div className={cn("relative min-w-0", wrapperClassName)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input className={cn("pl-9 sm:pl-9", className)} {...props} />
    </div>
  )
}
