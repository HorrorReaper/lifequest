# Journal Completion Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Saving a journal ends on an animated completion page in the motion language of the level-up/streak celebrations, and three step-layout leftovers from PR #90 are fixed.

**Architecture:** The glow, particle burst and ring of `CelebrationOverlay` become named exports of the same file, so the overlay and the new `JournalComplete` page share one motion. A small `CountUp` primitive counts the XP. `JournalComplete` waits for open celebrations through the user store and replaces the inline success markup in `EntryForm`. The polish items are local changes in `EntryForm` plus one helper in `journal-wizard.tsx`.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, framer-motion 12, zustand (`useUserStore`), Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-19-journal-complete-animation-design.md`

## Global Constraints

- Work in the worktree `C:\Users\patri\Projekte\LifeQuest\lifequest-journal-complete`, branch `feat/journal-complete-animation`. Never commit to `master`.
- Commit with `git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit ...`. Every commit message ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Run tests with `npx vitest run <files>`; typecheck with `npx tsc --noEmit`; lint changed files with `npx eslint <files>`. Turbopack does not work in this worktree (the `node_modules` junction); if a build is needed use `npx next build --webpack`.
- Level-up, streak and challenge-day celebrations must look and time exactly as before.
- Glow and burst only when the theme is not `white` and motion is not reduced (the overlay's existing rule).
- Copy (verbatim):
  - `new`: eyebrow `Reflection saved`, title `{templateName} complete`, text `Your journal entry is stored. Take the next useful action when you're ready.`
  - `first`: eyebrow `Reflection saved`, title `Your first reflection is saved`, text `That's the loop: reflect, act, grow. Here's where the rest of it lives.`
  - `edit`: eyebrow `Changes saved`, title `{templateName} updated`, text `Your journal entry is updated. The XP it earned stays as it was.`
- Every change is documented in `docs/` in the same task. Never touch the "Last verified" line in `docs/README.md`.

## Rulings taken while planning (spec amendments)

These are folded into the spec in Task 1's commit:

1. `CelebrationGlow` also takes `scale` (default `2.5`). The journal page passes `scale={1.6}` with `opacity={0.08}`: a 2.5× `size-96` disk is 960 px wide and would show hard clipped edges on desktop.
2. `CelebrationRing` also takes `pulse` (default `true`), so edit mode can leave the pulse out.
3. Under reduced motion the ring keeps the overlay's spring pop (the overlay behaves the same today); only the text parts switch to a plain fade without stagger.
4. Only `heading` and `divider` fields move above the question. Leading `prompt` fields (a card with a random prompt) stay in the field column.
5. The glow is clipped by the page root, which spans the shell body edge to edge (`-mx-4 px-4 sm:-mx-8 sm:px-8 overflow-x-clip`), not by the `max-w-xl` column.

## File map

| File | Change |
| --- | --- |
| `src/components/ui/celebration-overlay.tsx` | Export `CelebrationGlow`, `CelebrationParticles`, `CelebrationRing`; the overlay renders them |
| `src/components/ui/celebration-overlay.test.tsx` | New |
| `src/components/ui/count-up.tsx` | New `CountUp` |
| `src/components/ui/count-up.test.tsx` | New |
| `src/components/journal/journal-complete.tsx` | New `JournalComplete` |
| `src/components/journal/journal-complete.test.tsx` | New |
| `src/components/journal/entry-form.tsx` | Success screen renders `JournalComplete`; polish items |
| `src/components/journal/entry-form.test.tsx` | New assertions |
| `src/components/journal/journal-wizard.tsx` | New `journalAnswerHint` |
| `src/components/journal/journal-wizard.test.tsx` | Tests for it |
| `docs/features/journal.md`, `docs/features/gamification.md`, `docs/operations/testing.md`, `docs/reference/repository-map.md`, the spec | Docs |

---

### Task 1: Shared celebration pieces and CountUp

**Files:**
- Modify: `src/components/ui/celebration-overlay.tsx` (whole file)
- Create: `src/components/ui/celebration-overlay.test.tsx`
- Create: `src/components/ui/count-up.tsx`
- Create: `src/components/ui/count-up.test.tsx`
- Modify: `docs/operations/testing.md`, `docs/superpowers/specs/2026-12-19-journal-complete-animation-design.md`

**Interfaces:**
- Produces (used by Task 2):
  - `CelebrationGlow({ tone?: CelebrationTone = 'primary', opacity?: number = 0.15, scale?: number = 2.5 })`, renders `null` unless lively; root has `data-testid="celebration-glow"`.
  - `CelebrationParticles({ tone?: CelebrationTone = 'primary' })`, `null` unless lively; 16 elements with `data-testid="celebration-particle"`.
  - `CelebrationRing({ tone?: CelebrationTone = 'primary', badge: ReactNode, pulse?: boolean = true, pulseRepeat?: number = Infinity })`; the pulse element has `data-testid="celebration-ring-pulse"`.
  - `CountUp({ to: number, delay?: number = 0, duration?: number = 0.7, format?: (n: number) => string = String, className?: string })`.

- [ ] **Step 1: Write the failing overlay tests**

Create `src/components/ui/celebration-overlay.test.tsx`:

```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ theme: 'dark', reduce: false }))

vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: env.theme, setTheme: () => {} }),
}))
vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => env.reduce,
}))

import {
  CelebrationGlow,
  CelebrationOverlay,
  CelebrationParticles,
  CelebrationRing,
} from './celebration-overlay'

beforeEach(() => {
  env.theme = 'dark'
  env.reduce = false
})

afterEach(() => cleanup())

function renderOverlay() {
  return render(
    <CelebrationOverlay
      open
      onClose={() => {}}
      eyebrow="Level Up!"
      badge={7}
      title="Village"
      subtitle="Your city is growing!"
    />
  )
}

describe('CelebrationOverlay', () => {
  it('renders its eyebrow, badge, title, subtitle and the continue hint', () => {
    renderOverlay()
    const dialog = screen.getByRole('dialog', { name: 'Level Up!' })
    expect(dialog.textContent).toContain('7')
    expect(dialog.textContent).toContain('Village')
    expect(dialog.textContent).toContain('Your city is growing!')
    expect(dialog.textContent).toContain('Tap anywhere to continue')
  })

  it('shows the glow, the 16-particle burst and the ring pulse', () => {
    renderOverlay()
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
    expect(screen.getByTestId('celebration-ring-pulse')).toBeTruthy()
  })

  it('leaves out the glow, the burst and the pulse under reduced motion', () => {
    env.reduce = true
    renderOverlay()
    expect(screen.getByRole('dialog', { name: 'Level Up!' })).toBeTruthy()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.queryByTestId('celebration-ring-pulse')).toBeNull()
  })

  it('keeps a single pulse but no glow or burst in white mode', () => {
    env.theme = 'white'
    renderOverlay()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.getByTestId('celebration-ring-pulse')).toBeTruthy()
  })
})

describe('celebration pieces', () => {
  it('renders the ring badge and drops the pulse when asked', () => {
    render(<CelebrationRing badge="🌙" pulse={false} />)
    expect(screen.getByText('🌙')).toBeTruthy()
    expect(screen.queryByTestId('celebration-ring-pulse')).toBeNull()
  })

  it('renders the glow and burst on their own', () => {
    render(
      <div className="relative">
        <CelebrationGlow opacity={0.08} scale={1.6} />
        <CelebrationParticles />
      </div>
    )
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
  })

  it('renders nothing for glow and burst under reduced motion', () => {
    env.reduce = true
    const { container } = render(
      <>
        <CelebrationGlow />
        <CelebrationParticles />
      </>
    )
    expect(container.innerHTML).toBe('')
  })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/ui/celebration-overlay.test.tsx`
Expected: FAIL (`CelebrationGlow` etc. are not exported; no test ids).

- [ ] **Step 3: Rewrite `src/components/ui/celebration-overlay.tsx`**

Replace the whole file with:

```tsx
'use client'

import { useEffect, type ReactNode } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { useTheme } from '@/components/providers/theme-provider'
import { cn } from '@/lib/utils'

// Full class names, so Tailwind finds them. `streak` matches the flame in the
// top bar.
const TONES = {
  primary: {
    text: 'text-primary',
    fill: 'bg-primary',
    tint: 'bg-primary/10',
    border: 'border-primary',
    softBorder: 'border-primary/30',
  },
  streak: {
    text: 'text-orange-600 dark:text-orange-400',
    fill: 'bg-orange-500',
    tint: 'bg-orange-500/10',
    border: 'border-orange-500',
    softBorder: 'border-orange-500/30',
  },
} as const

export type CelebrationTone = keyof typeof TONES

/**
 * What every celebration piece decides by: white mode gets a calmer look, and
 * the glow and burst only play when the theme is not white and motion is not
 * reduced.
 */
function useCelebrationMotion() {
  const { theme } = useTheme()
  const reduceMotion = useReducedMotion()
  const isWhiteMode = theme === 'white'
  return { isWhiteMode, reduceMotion, lively: !isWhiteMode && !reduceMotion }
}

interface CelebrationOverlayProps {
  open: boolean
  onClose: () => void
  /** Small caps line above the ring, e.g. "Level Up!". */
  eyebrow: string
  /** What sits inside the ring: a level, a day number. */
  badge: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  /** Closes on its own after this long; a tap anywhere closes it sooner. */
  autoCloseMs?: number
  /** Colour of the ring, glow, burst and eyebrow. */
  tone?: CelebrationTone
}

/**
 * The full-screen "you did it" moment: dimmed backdrop, a glow, a burst of
 * particles, and a card with a pulsing ring. Shared by the level-up, streak
 * and challenge-day celebrations so they always feel like the same reward.
 * The journal's completion page (`src/components/journal/journal-complete.tsx`)
 * uses the same glow, burst and ring.
 *
 * With reduced motion the burst and the looping pulse are left out; the card
 * still fades in.
 */
export function CelebrationOverlay({
  open,
  onClose,
  eyebrow,
  badge,
  title,
  subtitle,
  autoCloseMs = 4000,
  tone = 'primary',
}: CelebrationOverlayProps) {
  const colors = TONES[tone]
  const { isWhiteMode } = useCelebrationMotion()

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(onClose, autoCloseMs)
    return () => clearTimeout(timer)
  }, [open, onClose, autoCloseMs])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="celebration-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={eyebrow}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className={cn(
            'fixed inset-0 z-[9999] flex cursor-pointer items-center justify-center backdrop-blur-sm',
            isWhiteMode ? 'bg-stone-100/75' : 'bg-black/60'
          )}
          onClick={onClose}
        >
          <CelebrationGlow tone={tone} />
          <CelebrationParticles tone={tone} />

          {/* Card */}
          <motion.div
            initial={{ scale: 0.6, opacity: 0, y: 24 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.8, opacity: 0, y: -16 }}
            transition={{ type: 'spring', stiffness: 320, damping: 22, delay: 0.05 }}
            className={cn(
              'relative mx-4 flex max-w-sm flex-col items-center gap-4 rounded-2xl border px-12 py-10 text-center',
              isWhiteMode
                ? 'border-stone-200 bg-white/95 shadow-[0_24px_80px_rgba(68,64,60,0.12)]'
                : cn(colors.softBorder, 'bg-background/95 shadow-2xl')
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <motion.p
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className={cn('text-xs font-semibold uppercase tracking-[0.2em]', colors.text)}
            >
              {eyebrow}
            </motion.p>

            <CelebrationRing tone={tone} badge={badge} />

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="space-y-1"
            >
              <p className="text-lg font-bold">{title}</p>
              {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.2 }}
              className="text-[11px] text-muted-foreground/60"
            >
              Tap anywhere to continue
            </motion.p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface CelebrationGlowProps {
  tone?: CelebrationTone
  /** Final opacity; the overlay's 0.15 sits on a dark backdrop. */
  opacity?: number
  /** Final scale of the `size-96` disk. */
  scale?: number
}

/**
 * The radial glow that swells behind a celebration, centred in its nearest
 * positioned ancestor. Left out in white mode and under reduced motion.
 */
export function CelebrationGlow({ tone = 'primary', opacity = 0.15, scale = 2.5 }: CelebrationGlowProps) {
  const { lively } = useCelebrationMotion()
  if (!lively) return null

  return (
    <div
      data-testid="celebration-glow"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <motion.div
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale, opacity }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
        className={cn('size-96 rounded-full', TONES[tone].fill)}
      />
    </div>
  )
}

/**
 * The burst of 16 particles flying out from the centre of a flex-centred,
 * positioned parent. Left out in white mode and under reduced motion.
 */
export function CelebrationParticles({ tone = 'primary' }: { tone?: CelebrationTone }) {
  const { lively } = useCelebrationMotion()
  if (!lively) return null

  const count = 16
  return (
    <>
      {Array.from({ length: count }).map((_, i) => {
        const angle = (i / count) * 360
        const distance = 140 + seededUnit(i + 1) * 80
        const size = 4 + seededUnit(i + 17) * 6
        const delay = 0.1 + seededUnit(i + 33) * 0.3
        const rad = (angle * Math.PI) / 180
        const tx = Math.cos(rad) * distance
        const ty = Math.sin(rad) * distance

        return (
          <motion.div
            key={i}
            data-testid="celebration-particle"
            className={cn('pointer-events-none absolute rounded-full', TONES[tone].fill)}
            style={{ width: size, height: size }}
            initial={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            animate={{ opacity: 0, x: tx, y: ty, scale: 0 }}
            transition={{ duration: 0.9, ease: 'easeOut', delay }}
          />
        )
      })}
    </>
  )
}

interface CelebrationRingProps {
  tone?: CelebrationTone
  /** What sits inside the ring: a level, a day number, an icon. */
  badge: ReactNode
  /** Whether the ring pulses at all. */
  pulse?: boolean
  /** Extra pulses after the first; the overlay loops forever. White mode always pulses once. */
  pulseRepeat?: number
}

/**
 * The ring that springs in with its badge and sends out a pulse. Under
 * reduced motion the pulse is left out.
 */
export function CelebrationRing({ tone = 'primary', badge, pulse = true, pulseRepeat = Infinity }: CelebrationRingProps) {
  const colors = TONES[tone]
  const { isWhiteMode, reduceMotion } = useCelebrationMotion()

  return (
    <motion.div
      initial={{ scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.25 }}
      className={cn(
        'relative flex size-28 items-center justify-center rounded-full border',
        colors.tint,
        isWhiteMode ? cn('border-2', colors.softBorder) : cn('border-4', colors.border)
      )}
    >
      <motion.span
        initial={{ scale: 1.4 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.3 }}
        className={cn('flex items-center justify-center text-5xl font-black tabular-nums', colors.text)}
      >
        {badge}
      </motion.span>

      {/* Ring pulse */}
      {pulse && !reduceMotion && (
        <motion.div
          data-testid="celebration-ring-pulse"
          className={cn('absolute inset-0 rounded-full', colors.border, isWhiteMode ? 'border-2' : 'border-4')}
          initial={{ scale: 1, opacity: 0.8 }}
          animate={{ scale: isWhiteMode ? 1.18 : 1.6, opacity: 0 }}
          transition={
            isWhiteMode
              ? { duration: 1.2, ease: 'easeOut', delay: 0.3 }
              : { duration: 1, ease: 'easeOut', delay: 0.3, repeat: pulseRepeat, repeatDelay: 0.8 }
          }
        />
      )}
    </motion.div>
  )
}

/** Deterministic pseudo-random in [0, 1), so server and client draw the same burst. */
function seededUnit(seed: number) {
  const x = Math.sin(seed * 999) * 10000
  return x - Math.floor(x)
}
```

- [ ] **Step 4: Run the overlay tests and the existing overlay users**

Run: `npx vitest run src/components/ui/celebration-overlay.test.tsx src/components/ui/streak-overlay.test.tsx`
Expected: PASS, all tests.

- [ ] **Step 5: Write the failing CountUp tests**

Create `src/components/ui/count-up.test.tsx`:

```tsx
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ reduce: false }))

vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => env.reduce,
}))

import { CountUp } from './count-up'

const xp = (n: number) => `+${n} XP`

beforeEach(() => {
  env.reduce = false
})

afterEach(() => cleanup())

function parts(container: HTMLElement) {
  return {
    visible: container.querySelector('[aria-hidden="true"]')?.textContent,
    spoken: container.querySelector('.sr-only')?.textContent,
  }
}

describe('CountUp', () => {
  it('starts at 0 and gives screen readers the final value from the start', () => {
    const { container } = render(<CountUp to={25} format={xp} delay={10} />)
    expect(parts(container)).toEqual({ visible: '+0 XP', spoken: '+25 XP' })
  })

  it('counts up to the final value', async () => {
    const { container } = render(<CountUp to={25} format={xp} duration={0.05} />)
    await waitFor(() => expect(parts(container).visible).toBe('+25 XP'), { timeout: 2000 })
  })

  it('shows the final value straight away under reduced motion', () => {
    env.reduce = true
    const { container } = render(<CountUp to={25} format={xp} />)
    expect(parts(container)).toEqual({ visible: '+25 XP', spoken: '+25 XP' })
  })

  it('renders plain numbers without a format', () => {
    env.reduce = true
    const { container } = render(<CountUp to={7} />)
    expect(parts(container).visible).toBe('7')
  })
})
```

- [ ] **Step 6: Run them and see them fail**

Run: `npx vitest run src/components/ui/count-up.test.tsx`
Expected: FAIL (module `./count-up` not found).

- [ ] **Step 7: Create `src/components/ui/count-up.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'

interface CountUpProps {
  /** The number it ends on. */
  to: number
  /** Seconds before the count starts. */
  delay?: number
  /** Seconds the count takes. */
  duration?: number
  /** Turns the current number into the visible text, e.g. `(n) => `+${n} XP``. */
  format?: (n: number) => string
  className?: string
}

/** Cubic ease-out. */
const EASE_OUT_CUBIC = [0.33, 1, 0.68, 1] as const

/**
 * A number that runs up from 0 to `to`. The moving number is hidden from
 * screen readers, which get the final text straight away. Under reduced
 * motion the final value shows at once.
 */
export function CountUp({ to, delay = 0, duration = 0.7, format = String, className }: CountUpProps) {
  const reduceMotion = useReducedMotion()
  const [value, setValue] = useState(0)

  useEffect(() => {
    if (reduceMotion) return
    const controls = animate(0, to, {
      delay,
      duration,
      ease: EASE_OUT_CUBIC,
      onUpdate: (latest) => setValue(Math.round(latest)),
    })
    return () => controls.stop()
  }, [to, delay, duration, reduceMotion])

  const shown = reduceMotion ? to : value

  return (
    <span className={className}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(to)}</span>
    </span>
  )
}
```

- [ ] **Step 8: Run the CountUp tests**

Run: `npx vitest run src/components/ui/count-up.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 9: Docs and spec amendments**

In `docs/operations/testing.md`, directly after the bullet that starts with `` - `src/components/ui/step-flow-shell.test.tsx` ``, add:

```markdown
- `src/components/ui/celebration-overlay.test.tsx`: the shared celebration (`CelebrationOverlay`): eyebrow, badge, title, subtitle and continue hint; the glow, the 16-particle burst and the ring pulse, all left out under reduced motion, and only the pulse in white mode; the exported `CelebrationRing` (badge, `pulse={false}`), `CelebrationGlow` and `CelebrationParticles` on their own.
- `src/components/ui/count-up.test.tsx`: `CountUp` starts at 0, counts up to its value, gives screen readers the final value from the first render, and shows the final value at once under reduced motion.
```

In the spec `docs/superpowers/specs/2026-12-19-journal-complete-animation-design.md`, apply the planning rulings:

- In "Shared celebration pieces", replace the `CelebrationGlow` bullet with:
  `- \`CelebrationGlow({ tone, opacity?, scale? })\`: the radial glow that scales from 0 over 0.8 s. \`opacity\` defaults to the overlay's \`0.15\` and \`scale\` to its \`2.5\`; the journal page passes \`opacity={0.08}\` and \`scale={1.6}\`, since it sits on the page background instead of a dark backdrop and a 2.5× disk would show clipped edges.`
- Replace the `CelebrationRing` bullet with:
  `- \`CelebrationRing({ tone, badge, pulse?, pulseRepeat? })\`: the ring with its badge and the pulse. \`pulse\` (default \`true\`) leaves the pulse out when false (edit mode). \`pulseRepeat\` defaults to \`Infinity\` (the overlay's looping pulse); the journal page passes \`1\`, so its ring pulses twice. White mode keeps its current single soft pulse, and reduced motion leaves the pulse out, as today.`
- In "Layout", replace "The column has `relative overflow-x-clip` so the glow can never cause horizontal scrolling." with: "The page root spans the shell body edge to edge (`relative -mx-4 overflow-x-clip px-4 sm:-mx-8 sm:px-8`), so the glow can never cause horizontal scrolling and is only cut at the body's edges."
- In "Reduced motion and white mode", append: "The ring keeps the overlay's spring pop, as it does in the overlay under reduced motion."
- In polish item 3, replace "Display-only fields (`heading`, `divider`) that lead a step" with "`heading` and `divider` fields that lead a step", and append: "Leading `prompt` fields (a card with a random prompt) stay in the field column."

- [ ] **Step 10: Typecheck, lint, commit**

Run: `npx tsc --noEmit` — expected: no output.
Run: `npx eslint src/components/ui/celebration-overlay.tsx src/components/ui/celebration-overlay.test.tsx src/components/ui/count-up.tsx src/components/ui/count-up.test.tsx` — expected: no problems.

```bash
git add src/components/ui/celebration-overlay.tsx src/components/ui/celebration-overlay.test.tsx src/components/ui/count-up.tsx src/components/ui/count-up.test.tsx docs/operations/testing.md docs/superpowers/specs/2026-12-19-journal-complete-animation-design.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(ui): share the celebration glow, burst and ring; add CountUp

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: JournalComplete page in the entry form

**Files:**
- Create: `src/components/journal/journal-complete.tsx`
- Create: `src/components/journal/journal-complete.test.tsx`
- Modify: `src/components/journal/entry-form.tsx` (imports at lines 1-58; success screen block starting at `// Success screen`, around lines 838-950)
- Modify: `src/components/journal/entry-form.test.tsx`
- Modify: `docs/features/journal.md`, `docs/features/gamification.md`, `docs/operations/testing.md`, `docs/reference/repository-map.md`

**Interfaces:**
- Consumes (Task 1): `CelebrationGlow`, `CelebrationParticles`, `CelebrationRing` from `@/components/ui/celebration-overlay`; `CountUp` from `@/components/ui/count-up`.
- Consumes (existing): `useUserStore` from `@/lib/stores/user-store` with state fields `pendingStreak`, `pendingChallengeDay`, `pendingLevelUp` (each `null` when nothing is pending).
- Produces: `JournalComplete(props: { icon: string; templateName: string; xpEarned: number; mode: JournalCompleteMode; returnTo?: { href: string; label: string } | null })`, `type JournalCompleteMode = 'new' | 'first' | 'edit'`. The column has `data-testid="journal-complete"`.

- [ ] **Step 1: Write the failing JournalComplete tests**

Create `src/components/journal/journal-complete.test.tsx`:

```tsx
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }))
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: 'dark', setTheme: () => {} }),
}))

import { useUserStore } from '@/lib/stores/user-store'
import { JournalComplete } from './journal-complete'

const streak = { from: 1, to: 2, usedFreeze: false, bonusXp: 0 }

beforeEach(() => {
  useUserStore.setState({ pendingStreak: null, pendingChallengeDay: null, pendingLevelUp: null })
})

afterEach(() => cleanup())

function renderPage(props: Partial<React.ComponentProps<typeof JournalComplete>> = {}) {
  return render(
    <JournalComplete icon="🌙" templateName="Evening Review" xpEarned={25} mode="new" {...props} />
  )
}

function column() {
  return screen.getByTestId('journal-complete')
}

describe('JournalComplete', () => {
  it('celebrates a new entry with its name, text, XP and burst', () => {
    renderPage()
    expect(screen.getByText('Reflection saved')).toBeTruthy()
    expect(screen.getByText('Evening Review complete')).toBeTruthy()
    expect(
      screen.getByText("Your journal entry is stored. Take the next useful action when you're ready.")
    ).toBeTruthy()
    expect(screen.getByText('+25 XP')).toBeTruthy()
    expect(screen.getAllByTestId('celebration-particle')).toHaveLength(16)
    expect(screen.getByTestId('celebration-glow')).toBeTruthy()
  })

  it('offers the journal and the dashboard after a new entry', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Journal' }))
    expect(nav.push).toHaveBeenLastCalledWith('/journal')
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }))
    expect(nav.push).toHaveBeenLastCalledWith('/dashboard')
  })

  it('offers the return destination instead of the dashboard when there is one', () => {
    renderPage({ returnTo: { href: '/plan', label: 'Back to plan' } })
    expect(screen.queryByRole('button', { name: 'Dashboard' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to plan' }))
    expect(nav.push).toHaveBeenLastCalledWith('/plan')
  })

  it('welcomes a first entry with the three next steps and one way on', () => {
    renderPage({ mode: 'first' })
    expect(screen.getByText('Your first reflection is saved')).toBeTruthy()
    expect(screen.getByText('Tasks & habits')).toBeTruthy()
    expect(screen.getByText('Come back tomorrow')).toBeTruthy()
    expect(screen.getByText('Your city')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Back to Journal' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'See your dashboard' }))
    expect(nav.push).toHaveBeenLastCalledWith('/dashboard?welcome=1')
  })

  it('keeps an edit quiet: no XP, no burst, no glow, no pulse', () => {
    renderPage({ mode: 'edit' })
    expect(screen.getByText('Changes saved')).toBeTruthy()
    expect(screen.getByText('Evening Review updated')).toBeTruthy()
    expect(screen.queryByText(/^\+\d+ XP$/)).toBeNull()
    expect(screen.queryByTestId('celebration-particle')).toBeNull()
    expect(screen.queryByTestId('celebration-glow')).toBeNull()
    expect(screen.queryByTestId('celebration-ring-pulse')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Changes saved.')
  })

  it('leaves the XP out when none was earned', () => {
    renderPage({ xpEarned: 0 })
    expect(screen.queryByText(/^\+\d+ XP$/)).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved.')
  })

  it('announces the save once', () => {
    renderPage()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved. +25 XP')
  })

  it('waits while the streak celebration is open, then plays', () => {
    useUserStore.setState({ pendingStreak: streak })
    renderPage()
    expect(column().getAttribute('aria-hidden')).toBe('true')
    expect(column().className).toContain('invisible')
    expect(screen.getByRole('status').textContent).toBe('')

    act(() => useUserStore.setState({ pendingStreak: null }))

    expect(column().getAttribute('aria-hidden')).toBeNull()
    expect(column().className).not.toContain('invisible')
    expect(screen.getByRole('status').textContent).toBe('Reflection saved. +25 XP')
  })

  it('waits while a level-up is open', () => {
    useUserStore.setState({ pendingLevelUp: 3 })
    renderPage()
    expect(column().getAttribute('aria-hidden')).toBe('true')

    act(() => useUserStore.setState({ pendingLevelUp: null }))

    expect(column().getAttribute('aria-hidden')).toBeNull()
  })

  it('stays shown once it has played', () => {
    renderPage()
    act(() => useUserStore.setState({ pendingLevelUp: 3 }))
    expect(column().getAttribute('aria-hidden')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Reflection saved. +25 XP')
  })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/journal/journal-complete.test.tsx`
Expected: FAIL (module `./journal-complete` not found).

- [ ] **Step 3: Create `src/components/journal/journal-complete.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion, type MotionProps } from 'framer-motion'
import { Building2, Flame, ListChecks } from 'lucide-react'
import { useUserStore } from '@/lib/stores/user-store'
import { Button } from '@/components/ui/button'
import { CountUp } from '@/components/ui/count-up'
import {
  CelebrationGlow,
  CelebrationParticles,
  CelebrationRing,
} from '@/components/ui/celebration-overlay'
import { cn } from '@/lib/utils'

export type JournalCompleteMode = 'new' | 'first' | 'edit'

interface JournalCompleteProps {
  /** The template's emoji, shown in the ring. */
  icon: string
  templateName: string
  xpEarned: number
  mode: JournalCompleteMode
  returnTo?: { href: string; label: string } | null
}

const FIRST_ENTRY_STEPS = [
  {
    icon: ListChecks,
    title: 'Tasks & habits',
    description: 'Add what you want to keep showing up for.',
  },
  {
    icon: Flame,
    title: 'Come back tomorrow',
    description: 'Journaling daily is what builds your streak.',
  },
  {
    icon: Building2,
    title: 'Your city',
    description: 'XP and coins from today are already waiting there.',
  },
]

function copyFor(mode: JournalCompleteMode, templateName: string) {
  switch (mode) {
    case 'first':
      return {
        eyebrow: 'Reflection saved',
        title: 'Your first reflection is saved',
        text: "That's the loop: reflect, act, grow. Here's where the rest of it lives.",
      }
    case 'edit':
      return {
        eyebrow: 'Changes saved',
        title: `${templateName} updated`,
        text: 'Your journal entry is updated. The XP it earned stays as it was.',
      }
    default:
      return {
        eyebrow: 'Reflection saved',
        title: `${templateName} complete`,
        text: "Your journal entry is stored. Take the next useful action when you're ready.",
      }
  }
}

/**
 * A part that fades up at `delay` seconds after the page starts playing.
 * Under reduced motion every part fades in plainly and together.
 */
function enter(delay: number, reduceMotion: boolean | null, rise = 8): MotionProps {
  if (reduceMotion) {
    return { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
  }
  return {
    initial: { opacity: 0, y: rise },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.45, ease: 'easeOut' },
  }
}

/**
 * The page a journal ends on: the template's icon springs into a ring with
 * the same glow, burst and pulse as the level-up and streak celebrations,
 * then the text, the XP counting up, and the ways on. An edit is quieter: no
 * glow, burst, pulse or XP.
 *
 * A streak, challenge-day or level-up celebration raised by the same save
 * opens on top. Until all of them are closed the page stays invisible and
 * still; then it plays once (the moment is latched, so a later celebration
 * never hides it again).
 */
export function JournalComplete({ icon, templateName, xpEarned, mode, returnTo = null }: JournalCompleteProps) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const celebrationOpen = useUserStore(
    (s) => s.pendingStreak !== null || s.pendingChallengeDay !== null || s.pendingLevelUp !== null
  )
  const [played, setPlayed] = useState(!celebrationOpen)
  // Adjusting state while rendering, the way React documents for state that
  // follows a changing input; it only ever flips once.
  if (!played && !celebrationOpen) setPlayed(true)

  const copy = copyFor(mode, templateName)
  const celebrate = mode !== 'edit'
  const showXp = celebrate && xpEarned > 0
  const announcement = showXp ? `${copy.eyebrow}. +${xpEarned} XP` : `${copy.eyebrow}.`

  return (
    <div className="relative -mx-4 overflow-x-clip px-4 sm:-mx-8 sm:px-8">
      {/* Kept mounted: a live region only announces text that changes inside it. */}
      <span role="status" className="sr-only">
        {played ? announcement : ''}
      </span>

      {/* Remounted when it starts playing, so the motion runs from the top in view. */}
      <div
        key={played ? 'played' : 'waiting'}
        data-testid="journal-complete"
        aria-hidden={played ? undefined : true}
        className={cn(
          'mx-auto flex max-w-xl flex-col items-center py-6 text-center sm:py-10',
          !played && 'invisible'
        )}
      >
        <div aria-hidden="true" className="relative flex size-28 items-center justify-center">
          {celebrate && <CelebrationGlow opacity={0.08} scale={1.6} />}
          {celebrate && <CelebrationParticles />}
          <CelebrationRing badge={icon} pulse={celebrate} pulseRepeat={1} />
        </div>

        <motion.p
          {...enter(0.35, reduceMotion, 8)}
          className="mt-7 text-xs font-semibold uppercase tracking-[0.2em] text-primary"
        >
          {copy.eyebrow}
        </motion.p>
        <motion.h2
          {...enter(0.45, reduceMotion)}
          className="mt-2 font-heading text-2xl font-semibold tracking-tight"
        >
          {copy.title}
        </motion.h2>
        <motion.p
          {...enter(0.55, reduceMotion)}
          className="mt-2 max-w-md text-sm leading-6 text-muted-foreground"
        >
          {copy.text}
        </motion.p>

        {showXp && (
          <motion.div
            {...enter(0.7, reduceMotion)}
            className="mt-5 rounded-full border bg-background px-4 py-1.5 text-sm font-semibold text-primary"
          >
            <CountUp to={xpEarned} delay={0.85} format={(n) => `+${n} XP`} />
          </motion.div>
        )}

        {mode === 'first' && (
          <motion.div
            {...enter(1.0, reduceMotion)}
            className="mt-6 grid w-full gap-2 text-left sm:grid-cols-3"
          >
            {FIRST_ENTRY_STEPS.map(({ icon: StepIcon, title, description }) => (
              <div key={title} className="rounded-xl border bg-muted/30 p-3">
                <StepIcon className="size-4 text-primary" />
                <p className="mt-2 text-xs font-semibold">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
              </div>
            ))}
          </motion.div>
        )}

        <motion.div
          {...enter(1.4, reduceMotion, 0)}
          className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row"
        >
          {mode === 'first' ? (
            <Button className="w-full" onClick={() => router.push('/dashboard?welcome=1')}>
              See your dashboard
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => router.push('/journal')}>
                Back to Journal
              </Button>
              {returnTo ? (
                <Button onClick={() => router.push(returnTo.href)}>{returnTo.label}</Button>
              ) : (
                <Button onClick={() => router.push('/dashboard')}>Dashboard</Button>
              )}
            </>
          )}
        </motion.div>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run the JournalComplete tests**

Run: `npx vitest run src/components/journal/journal-complete.test.tsx`
Expected: PASS (10 tests).

- [ ] **Step 5: Add the failing EntryForm assertion**

In `src/components/journal/entry-form.test.tsx`, inside `describe('EntryForm step layout', ...)`, add this test at the end of the block. The default `renderForm()` has one optional number field, so the only step is the final one and `save()` (the file's existing helper) submits it. The fake profile's `last_journal_date` is the same day, so no streak bonus: the save earns the template's 10 XP.

```tsx
  it('ends on the completion page with the template, the XP and the ways on', async () => {
    renderForm({ linkedMetrics: [] })
    await save()

    expect(await screen.findByText('Morning complete')).toBeTruthy()
    expect(screen.getByText('Reflection saved')).toBeTruthy()
    // CountUp: the visible number is still counting; the screen-reader copy is final.
    expect(screen.getAllByText('+10 XP').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Back to Journal' })).toBeTruthy()
  })
```

- [ ] **Step 6: Run it and see it fail**

Run: `npx vitest run src/components/journal/entry-form.test.tsx -t "completion page"`
Expected: FAIL (`Morning complete` not found; the old screen says `Reflection saved` only).

- [ ] **Step 7: Use `JournalComplete` in `EntryForm`**

In `src/components/journal/entry-form.tsx`:

1. Add the import after the `JournalDiscardDialog` import:

```tsx
import { JournalComplete } from './journal-complete'
```

2. Replace the whole `if (submitted) { ... }` block (from `// Success screen` down to its closing `}` before `return (` of the form) with:

```tsx
  // Success screen
  if (submitted) {
    return (
      <StepFlowShell
        icon={template.icon}
        title={template.name}
        subtitle={dateLabel}
        closeLabel="Close reflection"
        onClose={() => router.push(returnTo?.href ?? '/journal')}
        stepCount={stepCount}
        activeStep={stepCount - 1}
        hideProgress
      >
        <JournalComplete
          icon={template.icon}
          templateName={template.name}
          xpEarned={xpEarned}
          mode={firstEntry ? 'first' : existingEntryId ? 'edit' : 'new'}
          returnTo={returnTo}
        />
      </StepFlowShell>
    )
  }
```

3. Remove imports that are now unused: `CheckCircle2`, `Building2`, `Flame`, `ListChecks` from the `lucide-react` import. Keep `motion` (the step fields still use it) and `Button` (the footer uses it). Confirm with `npx eslint src/components/journal/entry-form.tsx`.

- [ ] **Step 8: Run the journal tests**

Run: `npx vitest run src/components/journal/entry-form.test.tsx src/components/journal/journal-complete.test.tsx`
Expected: PASS. The existing `findByText('Reflection saved')` and `findByText('Changes saved')` assertions keep passing because the eyebrow text is exactly that; the live region's text ends in `.` and does not match them.

- [ ] **Step 9: Docs**

`docs/features/journal.md`:
- Under "## Entry submission", in the paragraph "Steps 8 and 9 run only for a new entry. …", the sentence "The success screen then says "Changes saved" and shows no XP." stays true; leave it.
- In "### Step layout", replace the bullet "- The saved screen sits in the same shell without a progress bar; its close button goes to `returnTo` or `/journal`." with "- The saved screen sits in the same shell without a progress bar; its close button goes to `returnTo` or `/journal`. What it shows is described under [Completion page](#completion-page)."
- Add a new subsection directly after the "### Step layout" section (before "## Draft recovery"):

```markdown
### Completion page

After saving, `EntryForm` shows `JournalComplete` (`src/components/journal/journal-complete.tsx`) in the step shell. It uses the same glow, particle burst and ring as the level-up and streak celebrations (`CelebrationGlow`, `CelebrationParticles`, `CelebrationRing` from `src/components/ui/celebration-overlay.tsx`): the template's icon springs into a ring that pulses twice, then the eyebrow, title and text fade up, the XP pill counts up from 0 (`CountUp`, `src/components/ui/count-up.tsx`), and the buttons fade in. The buttons can be used from the start.

| Case | Eyebrow | Title | Extra |
| --- | --- | --- | --- |
| New entry | Reflection saved | {template} complete | `+N XP`; "Back to Journal" and `returnTo` or "Dashboard" |
| First entry (onboarding) | Reflection saved | Your first reflection is saved | `+N XP`; the three cards (Tasks & habits, Come back tomorrow, Your city) and "See your dashboard" (`/dashboard?welcome=1`) |
| Edit | Changes saved | {template} updated | no XP, no glow, burst or pulse |

The XP pill is left out when the save earned no XP. In white mode and under reduced motion there is no glow and no burst; under reduced motion the ring does not pulse, the XP shows its final value at once and the text appears with a plain fade. A screen reader hears "Reflection saved. +N XP" (or "Changes saved.") once.

A streak, challenge-day or level-up celebration raised by the same save opens on top of the page. While any of them is pending in the user store the page stays invisible and hidden from screen readers; when the last one closes it plays once, and it stays shown from then on.
```

`docs/features/gamification.md`, at the end of the second paragraph of "### Streak celebration" (the one ending "…until the streak celebration is closed."), append: " After a journal entry, the journal's completion page waits until these celebrations are closed and only then plays its own animation (see [Journal and insights](./journal.md#completion-page))."

`docs/reference/repository-map.md`: after the row `| Journal step layout | ... |`, add:

```markdown
| Journal completion page | `components/journal/journal-complete.tsx`, `components/ui/celebration-overlay.tsx` (shared glow, burst, ring), `components/ui/count-up.tsx` |
```

`docs/operations/testing.md`: after the two bullets added in Task 1, add:

```markdown
- `src/components/journal/journal-complete.test.tsx`: the journal's completion page: copy, buttons and destinations for a new entry, a first entry and an edit, `returnTo`; the XP, burst and glow left out of an edit and the XP left out when none was earned; the one-time announcement; invisible and silent while a streak or level-up celebration is pending, playing once they close, and staying shown afterwards.
```

- [ ] **Step 10: Typecheck, lint, commit**

Run: `npx tsc --noEmit` — expected: no output.
Run: `npx eslint src/components/journal/journal-complete.tsx src/components/journal/journal-complete.test.tsx src/components/journal/entry-form.tsx src/components/journal/entry-form.test.tsx` — expected: no problems.

```bash
git add src/components/journal/journal-complete.tsx src/components/journal/journal-complete.test.tsx src/components/journal/entry-form.tsx src/components/journal/entry-form.test.tsx docs/features/journal.md docs/features/gamification.md docs/reference/repository-map.md docs/operations/testing.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "feat(journal): end a journal on an animated completion page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Step-shell polish from PR #90

**Files:**
- Modify: `src/components/journal/journal-wizard.tsx` (add `journalAnswerHint` after `isDisplayOnlyJournalField`)
- Modify: `src/components/journal/journal-wizard.test.tsx`
- Modify: `src/components/journal/entry-form.tsx` (the step map inside `StepFlowShell` children and the trailing wrapper after it)
- Modify: `src/components/journal/entry-form.test.tsx`
- Modify: `docs/features/journal.md`, `docs/operations/testing.md` only if it describes the hint (it does not today; leave it otherwise)

**Interfaces:**
- Produces: `journalAnswerHint(field: TemplateField): string | null` exported from `src/components/journal/journal-wizard.tsx`.

- [ ] **Step 1: Write the failing hint tests**

In `src/components/journal/journal-wizard.test.tsx`, add `journalAnswerHint` to the import list from `./journal-wizard`, and add at the end of the file:

```tsx
describe('journalAnswerHint', () => {
  it('says Required. for a required field without a description', () => {
    expect(journalAnswerHint(field('a', 'textarea', { is_required: true }))).toBe('Required.')
  })

  it('shows only the description of an optional field', () => {
    expect(journalAnswerHint(field('a', 'textarea', { description: 'One line is enough.' }))).toBe(
      'One line is enough.'
    )
  })

  it('shows the description and Required. for a required field with a description', () => {
    expect(
      journalAnswerHint(field('a', 'textarea', { is_required: true, description: 'One line is enough.' }))
    ).toBe('One line is enough. Required.')
  })

  it('ends a description without a full stop before adding Required.', () => {
    expect(
      journalAnswerHint(field('a', 'textarea', { is_required: true, description: 'Pick the one that fits' }))
    ).toBe('Pick the one that fits. Required.')
  })

  it('keeps a description that already ends in a question mark', () => {
    expect(
      journalAnswerHint(field('a', 'textarea', { is_required: true, description: 'What stood out?' }))
    ).toBe('What stood out? Required.')
  })

  it('has nothing to say for an optional field without a description', () => {
    expect(journalAnswerHint(field('a', 'textarea', { description: '  ' }))).toBeNull()
  })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/journal/journal-wizard.test.tsx -t journalAnswerHint`
Expected: FAIL (`journalAnswerHint` is not exported).

- [ ] **Step 3: Add `journalAnswerHint`**

In `src/components/journal/journal-wizard.tsx`, directly after the `isDisplayOnlyJournalField` function, add:

```tsx
/**
 * The line under a step's answer field: its description, then "Required."
 * when it is required. A description without closing punctuation gets a full
 * stop so the two read as two sentences.
 */
export function journalAnswerHint(field: TemplateField): string | null {
  const description = field.description?.trim() ?? ''
  if (!field.is_required) return description || null
  if (!description) return 'Required.'
  const sentence = /[.!?…]$/.test(description) ? description : `${description}.`
  return `${sentence} Required.`
}
```

- [ ] **Step 4: Run the hint tests**

Run: `npx vitest run src/components/journal/journal-wizard.test.tsx`
Expected: PASS.

- [ ] **Step 5: Write the failing EntryForm polish tests**

In `src/components/journal/entry-form.test.tsx`, inside `describe('EntryForm step layout', ...)`, add:

```tsx
  it('says the description and Required. under a required answer with a description', () => {
    renderForm({
      fields: [{ ...firstField, description: 'One line is enough.' }, secondField],
      linkedMetrics: [],
    })
    expect(within(activePanel()).getByText('One line is enough. Required.')).toBeTruthy()
  })

  it('puts a leading heading field above the question', () => {
    const heading = {
      ...numberField,
      id: 'field-heading',
      field_type: 'heading',
      label: 'Looking back',
      is_required: false,
      description: null,
      sort_order: -1,
    } as TemplateField
    renderForm({ fields: [heading, firstField, secondField], linkedMetrics: [] })

    const panel = activePanel()
    const sectionHeading = within(panel).getByText('Looking back')
    const question = within(panel).getByRole('heading', { level: 1 })
    expect(sectionHeading.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('adds no space below a step that shows nothing under it', () => {
    renderSteps()
    expect(screen.getByTestId('journal-step-extras').className).not.toContain('mt-6')
  })

  it('keeps the space on the final step when the Metrics block shows under it', () => {
    // One field, so the only step is the final one, and the weight metric is
    // not fed by a field, so the Metrics block shows.
    renderForm({ linkedMetrics: [weight] })
    expect(screen.getByTestId('journal-step-extras').className).toContain('mt-6')
  })
```

(`weight` and `renderForm` are the file's existing helpers. `renderSteps()` passes `linkedMetrics: []` and its fields have no XP rules, so step 1 shows neither a Metrics block, an error nor a bonus note.)

- [ ] **Step 6: Run them and see them fail**

Run: `npx vitest run src/components/journal/entry-form.test.tsx -t "step layout"`
Expected: the four new tests FAIL (hint shows only the description; heading renders after the question; no `journal-step-extras` test id for the two spacing tests).

- [ ] **Step 7: Implement the polish in `EntryForm`**

In `src/components/journal/entry-form.tsx`:

1. Add to the imports: `import { cn } from '@/lib/utils'`, and add `journalAnswerHint` to the import list from `./journal-wizard`.

2. Add above the `steps.map(...)` render (next to `stepCount`, `isFinalStep`), after `isFinalStep` is defined:

```tsx
  // The Metrics block belongs to the final step; the error and the bonus note
  // show on every step. The area below the steps only takes space when one of
  // them is there.
  const showMetricsBlock = blockMetrics.length > 0 && activeStep >= steps.length - 1
  const showStepExtras = showMetricsBlock || Boolean(error) || previewBonusXp > 0
```

(`blockMetrics`, `error` and `previewBonusXp` are already defined above in the component; place these two lines after all three exist.)

3. Add a module-level constant near the top of the file, after the imports:

```tsx
/** Display-only fields that read as a section title, shown above a step's question. */
const LIFTED_FIELD_TYPES = new Set<TemplateField['field_type']>(['heading', 'divider'])
```

4. Replace the body of the `steps.map((step, stepIndex) => { ... })` callback with:

```tsx
            const headingId = `journal-step-${step.id}`
            const answer = step.answerField
            const hint = answer ? journalAnswerHint(answer) : null
            const answerIndex = answer ? step.fields.findIndex((field) => field.id === answer.id) : -1
            const liftedFields =
              answerIndex > 0
                ? step.fields.slice(0, answerIndex).filter((field) => LIFTED_FIELD_TYPES.has(field.field_type))
                : []
            const columnFields = step.fields.filter((field) => !liftedFields.includes(field))
            const fieldValue = (fieldId: string): FieldValue =>
              values[fieldId] ?? {
                field_id: fieldId,
                value_text: null,
                value_number: null,
                value_boolean: null,
                value_json: null,
              }

            return (
              <JournalStepPanel key={step.id} active={stepIndex === activeStep}>
                <div aria-labelledby={answer ? headingId : undefined} role="group" className="space-y-4">
                  {(liftedFields.length > 0 || prompt || answer) && (
                    <div className="mb-7 max-w-2xl">
                      {liftedFields.length > 0 && (
                        <div className="mb-4 space-y-3">
                          {liftedFields.map((field) => (
                            <FieldRenderer
                              key={field.id}
                              field={field}
                              value={fieldValue(field.id)}
                              onChange={(val) => updateValue(field.id, val)}
                              disabled={false}
                              suggestedInsightTags={suggestedInsightTags}
                            />
                          ))}
                        </div>
                      )}
                      {prompt && (
                        <p className="mb-2 text-sm leading-6 text-muted-foreground">
                          <span className="mr-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                            Today&apos;s question
                          </span>
                          {prompt}
                        </p>
                      )}
                      {answer && (
                        <h1
                          id={headingId}
                          className="text-[1.75rem] leading-tight font-semibold tracking-tight sm:text-[2rem]"
                        >
                          {answer.label}
                        </h1>
                      )}
                    </div>
                  )}

                  <div className="mx-auto max-w-2xl space-y-4">
                    {columnFields.map((field, fieldIndex) => (
                      <motion.div
                        key={field.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: fieldIndex * 0.04 }}
                      >
                        <FieldRenderer
                          field={field}
                          value={fieldValue(field.id)}
                          onChange={(val) => updateValue(field.id, val)}
                          disabled={false}
                          suggestedInsightTags={suggestedInsightTags}
                          labelPlacement={field.id === answer?.id ? 'external' : 'inline'}
                        />
                        {field.id === answer?.id && hint && (
                          <p className="mt-3 text-sm text-muted-foreground">{hint}</p>
                        )}
                        {fieldErrorId === field.id && (
                          <p
                            role="alert"
                            className="mt-3 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive"
                          >
                            {journalFieldProblem(field, values[field.id]) ??
                              'This prompt is required before you continue.'}
                          </p>
                        )}
                      </motion.div>
                    ))}
                  </div>
                </div>
              </JournalStepPanel>
            )
```

Check that `FieldValue` is already imported from `@/lib/types` (it is, in the existing type import).

5. Replace the opening of the trailing wrapper and its Metrics panel:

```tsx
          <div className="mx-auto mt-6 max-w-2xl space-y-4">
            {/* The Metrics block belongs to the final step, below its fields. */}
            {blockMetrics.length > 0 && (
              <JournalStepPanel active={activeStep >= steps.length - 1}>
```

with:

```tsx
          <div
            data-testid="journal-step-extras"
            className={cn('mx-auto max-w-2xl space-y-4', showStepExtras && 'mt-6')}
          >
            {/* The Metrics block belongs to the final step, below its fields. */}
            {blockMetrics.length > 0 && (
              <JournalStepPanel active={showMetricsBlock}>
```

Leave the rest of the wrapper (error, bonus note) as it is.

- [ ] **Step 8: Run the journal tests**

Run: `npx vitest run src/components/journal/`
Expected: PASS, all files.

- [ ] **Step 9: Docs**

In `docs/features/journal.md`, "### Step layout":

- Replace the sentence "Under the card the field's description appears, or `Required.` when it is required and has none." with "Under the card the field's description appears, followed by `Required.` when the field is required (`journalAnswerHint` in `src/components/journal/journal-wizard.tsx`, which adds a full stop to a description without closing punctuation); a required field without a description shows only `Required.`"
- Replace the sentence "Display-only headings, dividers, and prompts are grouped with the next answerable field." with "Display-only headings, dividers, and prompts are grouped with the next answerable field. Headings and dividers that lead a step are shown above its question (and above the \"Today's question\" line); prompts stay in the field column, and display-only fields after the last answer stay below it."
- Replace the bullet "- The Metrics block, an error message and the bonus-XP note sit below the steps, in the same column and at every width (the note is no longer desktop-only)." with "- The Metrics block (final step only), an error message and the bonus-XP note sit below the steps, in the same column and at every width (the note is no longer desktop-only). The area only takes space when one of them is shown, so other steps end directly under their field."

- [ ] **Step 10: Typecheck, lint, full suite, commit**

Run: `npx tsc --noEmit` — expected: no output.
Run: `npx eslint src/components/journal/entry-form.tsx src/components/journal/entry-form.test.tsx src/components/journal/journal-wizard.tsx src/components/journal/journal-wizard.test.tsx` — expected: no problems.
Run: `npx vitest run` — expected: all files pass (1 skipped test is pre-existing).

```bash
git add src/components/journal/entry-form.tsx src/components/journal/entry-form.test.tsx src/components/journal/journal-wizard.tsx src/components/journal/journal-wizard.test.tsx docs/features/journal.md
git -c user.name=HorrorReaper -c user.email=pe.business004@outlook.de commit -m "fix(journal): hint, heading placement and spacing in the step shell

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
