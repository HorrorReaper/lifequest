'use client'

import { useState } from 'react'
import { DashboardHeroScene } from '@/components/dashboard/DashboardHeroScene'
import { ScenePauseButton, useSceneVisibility } from '@/components/dashboard/SceneMotion'
import { AvatarFigure, STARTER_OUTFIT } from '@/components/profile/AvatarFigure'

export function TrailClosingScene() {
  const { ref, inView } = useSceneVisibility<HTMLDivElement>()
  const [paused, setPaused] = useState(false)

  return (
    <div
      ref={ref}
      data-hero-paused={paused || !inView}
      className="relative h-[max(116px,26vw)] overflow-hidden"
    >
      <DashboardHeroScene stage={2} veil={false} className="absolute inset-0" />
      <AvatarFigure
        equippedItems={STARTER_OUTFIT}
        walking
        decorative
        className="absolute bottom-[6%] left-[44%] h-[55%] w-auto text-primary"
      />
      <ScenePauseButton paused={paused} onChange={setPaused} />
    </div>
  )
}
