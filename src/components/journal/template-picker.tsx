// src/components/journal/template-picker.tsx

import Link from 'next/link'
import { IconTile } from '@/components/ui/icon-tile'
import { JournalTemplate } from '@/lib/types'
import { Plus } from 'lucide-react'

interface TemplatePickerProps {
  templates: JournalTemplate[]
  /** Shown in the page's recommended card, so it is left out here. */
  recommendedTemplateId?: string | null
}

export function TemplatePicker({ templates, recommendedTemplateId = null }: TemplatePickerProps) {
  if (templates.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-8 text-center">
        <p className="text-sm font-medium">No templates yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Create a template to start shaping your journaling ritual.
        </p>
        <Link
          href="/journal/templates/new"
          className="mt-4 inline-flex items-center gap-2 rounded-full border bg-background/70 px-4 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Plus className="size-4" />
          Create a template
        </Link>
      </div>
    )
  }

  const others = templates.filter((template) => template.id !== recommendedTemplateId)

  return (
    <div className="grid animate-in grid-cols-2 gap-3 duration-300 fade-in-0 slide-in-from-bottom-2 lg:grid-cols-3">
      {others.map((template) => (
        <Link
          key={template.id}
          href={`/journal/new/${template.id}`}
          className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <IconTile>{template.icon}</IconTile>
          <span className="min-w-0">
            <span className="line-clamp-2 text-sm font-semibold break-words">{template.name}</span>
            {template.description && (
              <span className="mt-1 hidden text-xs leading-5 text-muted-foreground sm:line-clamp-2">
                {template.description}
              </span>
            )}
          </span>
          <span className="mt-auto text-xs font-medium text-muted-foreground">
            +{template.xp_reward} XP
          </span>
        </Link>
      ))}

      {/* Spans the grid so it reads as a step after the templates rather than
          one more template competing with them. */}
      <Link
        href="/journal/templates/new"
        className="col-span-full flex items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-4 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Plus className="size-4" />
        New template
      </Link>
    </div>
  )
}
