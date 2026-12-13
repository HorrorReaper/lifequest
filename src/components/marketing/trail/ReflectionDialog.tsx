import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { RitualGreetingScene } from '@/components/dashboard/RitualGreetingScene'
import { FieldRenderer } from '@/components/journal/field-renderer'
import {
  JournalStepProgress,
  journalFieldProblem,
  isJournalFieldComplete,
} from '@/components/journal/journal-wizard'
import { Dialog, DialogTitle, DialogDescription, DialogContent } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { insightTypeLabel } from '@/lib/insights'
import type { FieldValue } from '@/lib/types'
import type { AvatarSlot } from '@/lib/avatar'
import { eveningFields, EVENING_XP } from '../evening-review'

export type Reflection = Record<string, FieldValue>

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  saved: Reflection | null
  onSave: (entry: Reflection) => void
  equippedItems: Record<AvatarSlot, string | null>
}

export function ReflectionDialog({ open, onOpenChange, saved, onSave, equippedItems }: Props) {
  const [values, setValues] = useState<Reflection>({})
  const [index, setIndex] = useState(0)
  const field = eveningFields[index]
  const value = values[field.id] ?? { field_id: field.id }
  const last = index === eveningFields.length - 1
  const blocked = !!journalFieldProblem(field, value)
  const answered = isJournalFieldComplete(field, value)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-light-surface=""
        className="trail-mode max-h-[92dvh] overflow-y-auto overscroll-contain sm:max-w-lg"
      >
        <RitualGreetingScene time="evening" equippedItems={equippedItems}>
          <DialogTitle className="text-lg font-semibold text-primary">Evening Review</DialogTitle>
        </RitualGreetingScene>
        <DialogDescription>
          Demo only. Your answers stay on this page until you reload.
        </DialogDescription>
        {saved ? (
          <>
            <p role="status" className="flex items-center gap-2 font-semibold text-primary">
              <Check size={18} />
              Review complete · +{EVENING_XP} XP
            </p>
            <dl className="grid gap-3">
              {eveningFields.map((item) => {
                const answer = saved[item.id]
                return (
                  <div key={item.id} className="rounded-xl border bg-card p-3">
                    <dt className="font-semibold">{item.label}</dt>
                    <dd className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                      {answer?.value_number != null
                        ? `${answer.value_number} / ${item.config.max}`
                        : answer?.value_text?.trim() || 'Skipped'}
                      {answer?.insight_type && (
                        <span className="mt-2 block text-xs text-primary">
                          {[
                            insightTypeLabel(answer.insight_type),
                            ...(answer.topic_tags ?? []),
                          ].join(' · ')}
                        </span>
                      )}
                    </dd>
                  </div>
                )
              })}
            </dl>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (blocked) return
              if (last) onSave(values)
              else setIndex(index + 1)
            }}
          >
            <div>
              <p className="flex justify-between font-medium text-primary">
                <span>
                  {index + 1} / {eveningFields.length} ·{' '}
                  {field.is_required ? 'Required' : 'Optional'}
                </span>
                <span>+{EVENING_XP} XP</span>
              </p>
              <JournalStepProgress activeStep={index} stepCount={eveningFields.length} />
            </div>
            <FieldRenderer
              key={field.id}
              field={field}
              value={value}
              onChange={(next) => setValues((prev) => ({ ...prev, [field.id]: next }))}
            />
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => (index ? setIndex(index - 1) : onOpenChange(false))}
              >
                <ArrowLeft />
                {index ? 'Back' : 'Close review'}
              </Button>
              <Button type="submit" disabled={blocked}>
                {last ? 'Save review' : !answered && !field.is_required ? 'Skip' : 'Next'}{' '}
                <ArrowRight />
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
