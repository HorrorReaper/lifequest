// Finishing everything for the day is celebrated at most once per user and
// day, however often the last item is unticked and ticked again. The day is
// the value and not part of the key, so nothing piles up in storage.

export type DayCelebrationKind = 'tasks' | 'habits'

function storageKey(kind: DayCelebrationKind, userId: string) {
  return `lifequest:day-celebrated:${kind}:${userId}`
}

/**
 * Claims the day's one celebration: true the first time, false after that.
 * Without usable storage it is always true -- a repeat is a smaller loss than
 * never celebrating at all.
 */
export function claimDayCelebration(kind: DayCelebrationKind, userId: string, today: string): boolean {
  try {
    const key = storageKey(kind, userId)
    if (window.localStorage.getItem(key) === today) return false
    window.localStorage.setItem(key, today)
  } catch {
    // Storage can be unavailable in hardened/private browser contexts.
  }
  return true
}

/** Gives the claim back, for a check-off that claimed it and then failed to save. */
export function releaseDayCelebration(kind: DayCelebrationKind, userId: string) {
  try {
    window.localStorage.removeItem(storageKey(kind, userId))
  } catch {
    // Nothing was stored, so there is nothing to give back.
  }
}
