import { markdownExcerpt } from '@/lib/markdown-text'
import type { FieldType } from '@/lib/types'

export interface ExcerptResponse {
  value_text: string | null
  value_json: unknown | null
  template_fields?: { field_type?: FieldType | null; sort_order?: number | null } | null
}

function writtenText(response: ExcerptResponse): string | null {
  switch (response.template_fields?.field_type) {
    case 'text':
    case 'textarea':
      return response.value_text?.trim() || null
    case 'markdown':
      return markdownExcerpt(response.value_text) || null
    case 'learning': {
      const learning = response.value_json as { title?: unknown; note?: unknown } | null
      const part = [learning?.title, learning?.note].find(
        (text): text is string => typeof text === 'string' && text.trim() !== ''
      )
      return part?.trim() ?? null
    }
    default:
      // A mood or a choice is stored as text too, but "good" says little
      // about the entry.
      return null
  }
}

/**
 * The first thing the user wrote in an entry, in the order of its questions,
 * for a list row. Null when the entry holds no written answer.
 */
export function entryExcerpt(responses: ExcerptResponse[] | null | undefined): string | null {
  const ordered = [...(responses ?? [])].sort(
    (a, b) => (a.template_fields?.sort_order ?? 0) - (b.template_fields?.sort_order ?? 0)
  )
  for (const response of ordered) {
    const text = writtenText(response)
    if (text) return text
  }
  return null
}
