'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { InsightDefaultSelect } from '@/components/template-builder/insight-default-select'
import type { InsightType } from '@/lib/types'

export type InsightDefaultField = {
  id: string
  label: string
  defaultInsightType: InsightType | null
}

interface SystemInsightDefaultsDialogProps {
  templateId: string
  templateName: string
  /** The template's text, textarea and markdown fields, in sort order. */
  fields: InsightDefaultField[]
}

const SAVE_ERROR = 'Insight defaults could not be saved.'

function storedValues(fields: InsightDefaultField[]): Record<string, InsightType | null> {
  return Object.fromEntries(fields.map((field) => [field.id, field.defaultInsightType]))
}

/**
 * Admin-only: sets which insight type new answers of a system template's text
 * fields start with. Everything else about a system template stays locked.
 */
export function SystemInsightDefaultsDialog({ templateId, templateName, fields }: SystemInsightDefaultsDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState(() => storedValues(fields))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleOpenChange(next: boolean) {
    if (next) {
      setValues(storedValues(fields))
      setError(null)
    }
    setOpen(next)
  }

  async function save() {
    const changes = fields
      .filter((field) => values[field.id] !== field.defaultInsightType)
      .map((field) => ({ fieldId: field.id, defaultInsightType: values[field.id] }))
    if (changes.length === 0) {
      setOpen(false)
      return
    }

    setSaving(true)
    setError(null)
    try {
      const response = await fetch(`/api/admin/templates/${templateId}/insight-defaults`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: changes }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null
        setError(body?.error ?? SAVE_ERROR)
        return
      }
      setOpen(false)
      router.refresh()
    } catch {
      setError(SAVE_ERROR)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        Insight defaults
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Insight defaults</DialogTitle>
          <DialogDescription>New entries of {templateName} start with these marks.</DialogDescription>
        </DialogHeader>

        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">This journal has no text fields.</p>
        ) : (
          <div className="space-y-4">
            {fields.map((field) => (
              <div key={field.id} className="space-y-2">
                <Label htmlFor={`insight-default-${field.id}`}>{field.label}</Label>
                <InsightDefaultSelect
                  id={`insight-default-${field.id}`}
                  value={values[field.id] ?? null}
                  disabled={saving}
                  onChange={(value) => setValues((current) => ({ ...current, [field.id]: value }))}
                />
              </div>
            ))}
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          {fields.length > 0 && (
            <Button type="button" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
