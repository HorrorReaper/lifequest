import { Share } from 'lucide-react'

/**
 * Why an iPhone or iPad cannot get reminders in the browser, and what to do.
 * `then` ends the sentence with what follows once the app is installed.
 */
export function IosInstallHint({ then }: { then: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border bg-muted/25 p-4 text-sm">
      <Share className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <p className="leading-relaxed text-muted-foreground">
        On iPhone and iPad, reminders need LifeQuest on your home screen. Tap the Share button, choose
        &ldquo;Add to Home Screen&rdquo;, {then}
      </p>
    </div>
  )
}
