'use client'

import { INSIGHT_TYPES, isInsightType } from '@/lib/insights'
import type { InsightType } from '@/lib/types'

interface InsightDefaultSelectProps {
  /** Ties the select to its `<Label htmlFor>`, which gives it its name. */
  id: string
  value: InsightType | null
  onChange: (value: InsightType | null) => void
  disabled?: boolean
}

/** Picks the insight type a text field's new answers start with, or none. */
export function InsightDefaultSelect({ id, value, onChange, disabled = false }: InsightDefaultSelectProps) {
  return (
    <select
      id={id}
      value={value ?? ''}
      disabled={disabled}
      onChange={(event) => onChange(isInsightType(event.target.value) ? event.target.value : null)}
      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
    >
      <option value="">Nothing</option>
      {INSIGHT_TYPES.map((type) => (
        <option key={type.value} value={type.value}>
          {type.label}
        </option>
      ))}
    </select>
  )
}
