'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Stop the landscape and avatar together while the scene is off screen. */
export function useSceneVisibility<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return { ref, inView }
}

export function ScenePauseButton({
  paused,
  onChange,
}: {
  paused: boolean
  onChange: (paused: boolean) => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-pressed={paused}
      aria-label={paused ? 'Play the scene' : 'Pause the scene'}
      onClick={() => onChange(!paused)}
      className="absolute top-1 right-1 z-20 text-foreground/60 hover:text-foreground motion-reduce:hidden"
    >
      {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
    </Button>
  )
}
