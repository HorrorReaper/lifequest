import type { ReactNode } from 'react'

interface CalmNoteProps {
  title: string
  text: string
  /** What to do about it, if anything. */
  children?: ReactNode
}

/** An empty view, said in plain words on the page instead of a dashed box. */
export function CalmNote({ title, text, children }: CalmNoteProps) {
  return (
    <div className="px-1 pt-2">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}
