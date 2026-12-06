'use client'

import { Fraunces } from 'next/font/google'
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Pause, Play } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { useTheme } from '@/components/providers/theme-provider'
import { AvatarFigure } from '@/components/profile/AvatarFigure'
import { Button } from '@/components/ui/button'
import { SpeechBubble } from '@/components/ui/speech-bubble'
import { DashboardHeroScene } from '@/components/dashboard/DashboardHeroScene'
import { DashboardOfficeScene, OfficeDesk } from '@/components/dashboard/DashboardOfficeScene'
import { JogTrail, TrailBench } from '@/components/dashboard/HeroTrailExtras'
import type { AvatarSlot } from '@/lib/avatar'
import { sceneLine, TRAIL_SCENE, type HeroScene } from '@/lib/hero-scene'
import { cn } from '@/lib/utils'
import type { DayProgress, DayStage } from '@/lib/day-progress'

// Scoped to this component only -- must not touch the app's global
// font-sans/Inter setup in src/app/layout.tsx, the same isolation rule the
// Nightfall landing page redesign followed for its own fonts (see
// docs/superpowers/specs/2026-08-21-landing-page-nightfall-city-design.md).
const fraunces = Fraunces({ subsets: ['latin'], weight: ['600'] })

interface DashboardGreetingProps {
  username: string | null
  /** Drives the hiker's gear: hat, jacket, pack and shoes. */
  equippedItems: Record<AvatarSlot, string | null>
  /** Today in words, e.g. "Saturday, October 25", in the user's timezone. */
  dateLabel?: string
  /**
   * Minutes past midnight in the profile timezone, measured on the server.
   * Picks "Good morning / afternoon / evening"; without it the greeting is
   * "Welcome back".
   */
  nowMinutes?: number
  /** How much of today is done; picks the scene's stage. */
  progress?: DayProgress
  /**
   * What the hiker is doing right now (`heroSceneFor`): walking the trail,
   * at a desk in the office (Deep Work), jogging (Exercise) or resting on a
   * bench (Break). Walking the trail when left out.
   */
  scene?: HeroScene
}

/**
 * The opening words for the time of day: morning from 05:00, afternoon from
 * 12:00, evening from 18:00 and through the night.
 */
export function greetingFor(nowMinutes: number | undefined): string {
  if (nowMinutes === undefined || !Number.isFinite(nowMinutes)) return 'Welcome back'
  const hour = Math.floor(nowMinutes / 60)
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/**
 * How long the hiker takes to walk onto the path, in seconds. It fades in one
 * body width left of its place and covers that distance at an even pace,
 * swinging its arms and legs as it does all the time (`AvatarFigure` with
 * `walking`).
 */
export const WALK_SECONDS = 1.6

/** How far apart the scene's stages arrive while it walks, in milliseconds. */
export const STAGE_STEP_MS = 600

const noSubscription = () => () => {}

/** Where the viewer's choice to pause the scene is remembered, per browser. */
export const HERO_PAUSE_KEY = 'lifequest:hero-scene-paused'
const PAUSE_EVENT = 'lifequest-hero-pause'

/**
 * Whether the viewer paused the scene, read from localStorage. A store
 * rather than state, so the server render (never paused) and the browser's
 * remembered choice do not disagree during hydration.
 */
const pausePreference = {
  subscribe(onChange: () => void) {
    window.addEventListener('storage', onChange)
    window.addEventListener(PAUSE_EVENT, onChange)
    return () => {
      window.removeEventListener('storage', onChange)
      window.removeEventListener(PAUSE_EVENT, onChange)
    }
  },
  get(): boolean {
    try {
      return window.localStorage.getItem(HERO_PAUSE_KEY) === 'true'
    } catch {
      return false
    }
  },
  set(paused: boolean) {
    try {
      window.localStorage.setItem(HERO_PAUSE_KEY, String(paused))
    } catch {
      // A private window may refuse storage; the button still works for
      // this page, it just is not remembered.
    }
    window.dispatchEvent(new Event(PAUSE_EVENT))
  },
}

/**
 * The top of the dashboard: the hiker from onboarding says hello in a speech
 * bubble while it walks through a small landscape, which fills in as the day's steps get done (see
 * `DashboardHeroScene` and `dayProgress`). Level, XP, coins and streak used
 * to live in a hero card here; they are in the top bar on every page now
 * (see `AppTopBar`).
 *
 * Kept short on purpose (160px on a phone): the greeting is orientation, and
 * the next step below it is the part of the page that asks for attention.
 *
 * On load the hiker walks in from the left and the world grows stage by stage
 * up to today's while it walks. After that it keeps walking on the spot while
 * the landscape drifts past, for as long as the page is open.
 * The movement stops while the hero is scrolled out of view, and a button in
 * the corner pauses it for good (remembered per browser) -- moving content
 * beside other content needs a way to stop it. Anyone who asked for less
 * motion gets the finished scene, standing still, straight away.
 *
 * During a Deep Work block of today's plan the hiker sits in an office
 * instead, cap and pack off, tapping at a laptop. During Exercise it jogs the
 * trail, pack off, while the ground drifts by twice as fast; during a Break it
 * sits on a bench with a steaming cup and the landscape stands still. In each
 * the bubble adds what the block is and until when.
 */
export function DashboardGreeting({
  username,
  equippedItems,
  dateLabel,
  nowMinutes,
  progress,
  scene = TRAIL_SCENE,
}: DashboardGreetingProps) {
  const { theme } = useTheme()
  const office = scene.kind === 'office'
  const jogging = scene.kind === 'exercise'
  const resting = scene.kind === 'break'
  const line = sceneLine(scene)
  // Gear the hiker takes off for the scene: cap and pack indoors, the pack
  // for a jog or a sit on the bench.
  const worn = office
    ? { ...equippedItems, hat: null, backpack: null }
    : jogging || resting
      ? { ...equippedItems, backpack: null }
      : equippedItems
  const name = username ?? 'Adventurer'
  const opening = greetingFor(nowMinutes)
  const stage = progress?.stage ?? 0
  const reduceMotion = useReducedMotion()
  // How far the walk has grown the scene so far; it climbs to `stage` one
  // step at a time, and never past it.
  const [reached, setReached] = useState<DayStage>(0)

  useEffect(() => {
    if (reduceMotion) return
    const timers: ReturnType<typeof setTimeout>[] = []
    for (let next = 1; next <= stage; next += 1) {
      timers.push(
        setTimeout(
          () => setReached((current) => Math.max(current, next) as DayStage),
          STAGE_STEP_MS * next
        )
      )
    }
    return () => timers.forEach(clearTimeout)
  }, [stage, reduceMotion])

  const shownStage = reduceMotion ? stage : (Math.min(reached, stage) as DayStage)

  const pausedByViewer = useSyncExternalStore(
    pausePreference.subscribe,
    pausePreference.get,
    () => false
  )
  // The walk starts once the page is live, together with the hero's fade-in:
  // in the server's HTML the CSS would start it before anyone can see it.
  const live = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false
  )
  // No point moving a landscape nobody can see.
  const heroRef = useRef<HTMLElement | null>(null)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const node = heroRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <motion.section
      ref={heroRef}
      data-hero-paused={pausedByViewer || !inView ? 'true' : 'false'}
      aria-labelledby="dashboard-greeting"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="relative h-40 overflow-hidden rounded-2xl border shadow-sm sm:h-44"
    >
      {office ? (
        <DashboardOfficeScene className="absolute inset-0" />
      ) : (
        <DashboardHeroScene
          stage={shownStage}
          pace={jogging ? 2 : resting ? 0 : 1}
          className="absolute inset-0"
        />
      )}

      {/* Up to the hiker's left edge (58%); the bubble's tail reaches into
          the empty space beside the figure. */}
      <div className="relative z-10 max-w-[58%] py-4 pr-3 pl-4 sm:py-5 sm:pl-5">
        {/* With a block's line the bubble holds two more lines; on the
            narrowest phones the date makes room for them and is only read
            out. */}
        {dateLabel && (
          <p
            className={cn(
              'mb-1.5 text-sm text-muted-foreground',
              line && 'max-[359px]:sr-only'
            )}
          >
            {dateLabel}
          </p>
        )}
        {/* The hiker's speech bubble, its tail pointing right at it. The
            heading inside stays the page's h1. */}
        <SpeechBubble data-slot="hero-bubble">
          {theme === 'trail' ? (
            <h1
              id="dashboard-greeting"
              className={`${fraunces.className} text-lg leading-snug sm:text-2xl`}
            >
              {opening}, {name}.
            </h1>
          ) : (
            <h1
              id="dashboard-greeting"
              className="font-heading text-lg leading-snug font-semibold sm:text-2xl"
            >
              {opening}, {name} 👋
            </h1>
          )}
          {/* The time first, so a long title is what gets cut short. */}
          {line && <p className="line-clamp-2 text-sm text-muted-foreground">{line}</p>}
        </SpeechBubble>
        {progress && progress.total > 0 && (
          <p className="sr-only">
            Your day so far: {progress.done} of {progress.total} steps done.
          </p>
        )}
      </div>

      {office ? (
        // At the desk: no walk-in, cap and pack off indoors, arms tapping at
        // the laptop (`.hero-typing` in globals.css). The desk is laid over
        // the figure in a box of the same size.
        <div
          data-slot="hero-worker"
          className="hero-typing absolute bottom-1 left-[58%] z-10"
        >
          <AvatarFigure
            equippedItems={worn}
            pose="working"
            decorative
            className="h-24 w-auto text-primary sm:h-28"
          />
          <OfficeDesk className="absolute inset-0 h-full w-full" />
        </div>
      ) : resting ? (
        // On a bench by the path for the break: no walk-in, the bench behind
        // the figure, which drops onto its seat (`rest` pose) holding a cup
        // whose steam rises (`.avatar-steam`).
        <div data-slot="hero-rester" className="absolute bottom-1 left-[58%] z-10">
          <TrailBench />
          <AvatarFigure
            equippedItems={worn}
            pose="rest"
            decorative
            className="relative h-24 w-auto text-primary sm:h-28"
          />
        </div>
      ) : (
        // Ends on the path, right of the words so it never sits on them: the
        // avatar, the smiling hiker in the gear the user wears, swinging its
        // arms and legs on its own (`.trail-walker` in globals.css). The outer
        // layer walks it in once (`.hero-walker`). During Exercise it jogs
        // (`.trail-jogger`), leaning forward, with speed lines behind it.
        <div
          data-slot="hero-walker"
          className={cn('absolute bottom-1 left-[58%] z-10', live && 'hero-walker')}
          style={{ '--hero-walk-in': `${WALK_SECONDS}s` } as CSSProperties}
        >
          {jogging && <JogTrail />}
          <AvatarFigure
            equippedItems={worn}
            walking
            pose={jogging ? 'jog' : 'stride'}
            decorative
            className="relative h-24 w-auto text-primary sm:h-28"
          />
        </div>
      )}

      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-pressed={pausedByViewer}
        aria-label={pausedByViewer ? 'Play the scene' : 'Pause the scene'}
        onClick={() => pausePreference.set(!pausedByViewer)}
        className="absolute top-1 right-1 z-20 text-foreground/60 hover:text-foreground motion-reduce:hidden"
      >
        {pausedByViewer ? <Play className="size-4" /> : <Pause className="size-4" />}
      </Button>
    </motion.section>
  )
}
