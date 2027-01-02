'use client'

import { useEffect, useState } from 'react'
import { Loader2, Moon, Sun, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { IosInstallHint } from '@/components/settings/IosInstallHint'
import { usePromptDismissal } from '@/components/dashboard/prompt-dismissal'
import { enablePush, pushSupport, vapidPublicKey } from '@/lib/push-client'
import { PUSH_BLOCKED_MESSAGE, type ReminderKind } from '@/lib/push-subscription'

/** A reminder the server sends, with the local time it goes out. */
export interface OfferedReminder {
  kind: ReminderKind
  time: string
}

interface ReminderOfferCardProps {
  userId: string
  /** Empty while there is nothing to offer: no first day yet, or a device already has reminders. */
  reminders: OfferedReminder[]
}

const LABELS: Record<ReminderKind, { label: string; icon: LucideIcon }> = {
  daily_plan: { label: 'Plan your day', icon: Sun },
  evening_review: { label: 'Evening review', icon: Moon },
}

/** What this browser can do about the offer; `hidden` also before it is known. */
type Offer = 'hidden' | 'switches' | 'install-first'

function offerForThisBrowser(): Offer {
  if (vapidPublicKey() === null) return 'hidden'
  const support = pushSupport()
  if (support === 'ios-needs-install') return 'install-first'
  // Once blocked, only the browser's own settings can undo it.
  return support === 'supported' && Notification.permission !== 'denied' ? 'switches' : 'hidden'
}

/**
 * Offers the reminders once on the dashboard, after the first plan or entry
 * (docs/features/push-notifications.md#the-offer-on-the-dashboard). The
 * browser asks for permission only after "Remind me". From then on they are
 * managed in Settings (PushReminderCard).
 */
export function ReminderOfferCard({ userId, reminders }: ReminderOfferCardProps) {
  const { dismissed, dismiss } = usePromptDismissal(`lifequest-reminder-offer-dismissed-${userId}`)
  const [offer, setOffer] = useState<Offer>('hidden')
  const [unwanted, setUnwanted] = useState<ReminderKind[]>([])
  const [state, setState] = useState<'idle' | 'saving' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Only the browser knows, so the server render shows nothing.
    async function detect() {
      setOffer(offerForThisBrowser())
    }
    void detect()
  }, [])

  const wanted = reminders.filter(({ kind }) => !unwanted.includes(kind))

  async function turnOn() {
    setState('saving')
    setError(null)
    // One after the other: the first asks for permission and subscribes the
    // browser, the second uses that subscription.
    for (const { kind } of wanted) {
      const result = await enablePush(kind)
      if (!result.ok) {
        setError(
          result.reason === 'denied' ? PUSH_BLOCKED_MESSAGE : 'Could not turn the reminders on. Try again.'
        )
        setState('idle')
        return
      }
    }
    setState('done')
  }

  if (dismissed || offer === 'hidden' || reminders.length === 0) return null

  if (state === 'done') {
    return (
      <p role="status" className="rounded-2xl border bg-card p-5 text-sm">
        <span className="font-semibold">You will be reminded on this device.</span>{' '}
        <span className="text-muted-foreground">You can change that in Settings.</span>
      </p>
    )
  }

  return (
    <section aria-labelledby="reminder-offer-title" className="rounded-2xl border bg-card p-5">
      <h2 id="reminder-offer-title" className="text-lg leading-snug font-semibold">
        Want a reminder tomorrow?
      </h2>

      {offer === 'install-first' ? (
        <>
          <div className="mt-3">
            <IosInstallHint then="then open LifeQuest from there." />
          </div>
          <Button type="button" variant="outline" size="lg" className="mt-4" onClick={dismiss}>
            Not now
          </Button>
        </>
      ) : (
        <>
          <p className="mt-0.5 text-sm text-muted-foreground">Only on days you have not done it yet.</p>
          <div className="mt-2 divide-y">
            {reminders.map(({ kind, time }) => {
              const { label, icon: Icon } = LABELS[kind]
              const id = `reminder-offer-${kind}`
              return (
                <div key={kind} className="flex min-h-12 items-center gap-3">
                  <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                  <Label htmlFor={id} className="min-w-0 flex-1 py-3 text-base font-normal sm:text-sm">
                    <span>
                      {label} <span className="text-muted-foreground">· {time}</span>
                    </span>
                  </Label>
                  <Switch
                    id={id}
                    checked={!unwanted.includes(kind)}
                    disabled={state === 'saving'}
                    onCheckedChange={(next) =>
                      setUnwanted((current) =>
                        next ? current.filter((other) => other !== kind) : [...current, kind]
                      )
                    }
                  />
                </div>
              )
            })}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              size="lg"
              className="flex-1 sm:min-w-48 sm:flex-none"
              onClick={turnOn}
              disabled={state === 'saving' || wanted.length === 0}
            >
              {state === 'saving' && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Remind me
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={dismiss} disabled={state === 'saving'}>
              Not now
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
