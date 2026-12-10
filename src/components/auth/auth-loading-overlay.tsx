'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AvatarFigure, STARTER_OUTFIT } from '@/components/profile/AvatarFigure'

// The (app) layout awaits supabase.auth.getUser() before it can render
// anything, and Next's loading.tsx cannot cover that: a segment's own
// loading.tsx wraps its page and nested layouts, never that segment's own
// layout. So the gap between "credentials accepted" and the dashboard
// actually painting has no framework-level fallback — this overlay is it.
// It must stay mounted for that whole gap, so callers should not reset
// their `loading` state before navigating; let the route swap unmount this.

const TIPS = [
  'Journaling daily is what keeps your streak alive.',
  'Every completed task and habit earns XP and coins.',
  'Your Today Plan turns a scattered day into three clear outcomes.',
  'Quests turn small wins into visible rewards.',
  'Habits are simple by design: one action, done or not, every day.',
  'Coins buy new gear for your hiker on your profile.',
  'Insights you mark in your journal become your personal learning library.',
]

const TIP_INTERVAL_MS = 2800

/**
 * Full screen while the app loads after sign-in: the hiker from the auth
 * screens walks on the spot (`.trail-walker`) above the label and a rotating
 * tip, on the page's own background.
 */
export function AuthLoadingOverlay({ label }: { label: string }) {
  const reduceMotion = useReducedMotion()
  const [tipIndex, setTipIndex] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIndex((index) => (index + 1) % TIPS.length)
    }, TIP_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div
      data-slot="auth-loading-overlay"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background text-foreground"
    >
      <div className="relative flex w-full max-w-xs flex-col items-center gap-6 px-6 text-center">
        <div className="flex flex-col items-center">
          <AvatarFigure
            equippedItems={STARTER_OUTFIT}
            walking={!reduceMotion}
            decorative
            className="h-24 w-auto text-primary"
          />
          {/* The path under its feet. */}
          <span aria-hidden="true" className="-mt-1 h-1.5 w-28 rounded-full bg-[#e3d6b4] dark:bg-[#5a5240]" />
        </div>

        <div role="status" aria-live="polite" className="space-y-3">
          <p className="text-sm font-medium">{label}</p>

          <AnimatePresence mode="wait">
            <motion.p
              key={tipIndex}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.3 }}
              className="text-xs leading-relaxed text-muted-foreground"
            >
              {TIPS[tipIndex]}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
