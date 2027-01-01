import { useCallback, useEffect, useRef, useState } from 'react'

/** An item just ticked off: its tick is playing, then its row closes. */
export type SettlingPhase = 'ticked' | 'leaving'

const TICK_MS = 720
const CLOSE_MS = 240
/** Under reduced motion: long enough to see the tick. */
const STILL_MS = 450

/**
 * Keeps an item that was just ticked off where it is until its tick has
 * played and its row has closed, instead of letting it jump to the done ones
 * on the tap itself.
 */
export function useSettling(reduceMotion: boolean | null) {
  const [settling, setSettling] = useState<ReadonlyMap<string, SettlingPhase>>(() => new Map())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>[]>())

  const release = useCallback((id: string) => {
    timers.current.get(id)?.forEach(clearTimeout)
    timers.current.delete(id)
    setSettling((current) => {
      if (!current.has(id)) return current
      const next = new Map(current)
      next.delete(id)
      return next
    })
  }, [])

  const settle = useCallback(
    (id: string) => {
      timers.current.get(id)?.forEach(clearTimeout)
      const phase = (value: SettlingPhase) => setSettling((current) => new Map(current).set(id, value))
      phase('ticked')
      timers.current.set(
        id,
        reduceMotion
          ? [setTimeout(() => release(id), STILL_MS)]
          : [
              setTimeout(() => phase('leaving'), TICK_MS),
              setTimeout(() => release(id), TICK_MS + CLOSE_MS),
            ]
      )
    },
    [reduceMotion, release]
  )

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((list) => list.forEach(clearTimeout))
  }, [])

  return { settling, settle, release }
}
