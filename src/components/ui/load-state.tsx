import type { ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface LoadStateProps {
  /** What is being loaded, in lower case: "tasks". */
  label: string
  loading: boolean
  error: string | null
  onRetry: () => void
  children: ReactNode
}

/** A list that is still loading, could not be loaded, or is there. */
export function LoadState({ label, loading, error, onRetry, children }: LoadStateProps) {
  if (loading) {
    return (
      <div
        className="h-48 animate-pulse rounded-2xl border bg-muted/50"
        role="status"
        aria-label={`Loading ${label}`}
      />
    )
  }
  if (!error) return children
  return (
    <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4">
      <div className="flex gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div>
          <p className="text-sm font-medium">Could not load {label}</p>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={onRetry} className="mt-3">
            Retry
          </Button>
        </div>
      </div>
    </div>
  )
}
