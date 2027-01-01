'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { playTickSound, setCheckSounds, useCheckSounds } from '@/lib/check-sound'

/** Turns the sounds of ticking things off on and off, on this device. */
export function SoundsCard() {
  const on = useCheckSounds()

  return (
    <Card className="border-border/50">
      <CardHeader>
        <CardTitle>Sounds</CardTitle>
        <CardDescription>Applies to this device.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/25 p-4">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="check-sounds" className="text-sm font-semibold">
              Check-off sounds
            </Label>
            <p id="check-sounds-hint" className="text-xs leading-relaxed text-muted-foreground">
              A short wooden knock when you tick off a task or a habit, and a few notes when everything for the day is done.
            </p>
          </div>
          <Switch
            id="check-sounds"
            checked={on}
            onCheckedChange={(next) => {
              setCheckSounds(next)
              // So switching it on says what was switched on.
              if (next) playTickSound()
            }}
            aria-describedby="check-sounds-hint"
          />
        </div>
      </CardContent>
    </Card>
  )
}
