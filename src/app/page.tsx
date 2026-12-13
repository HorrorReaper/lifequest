import type { Metadata } from 'next'
import { Fraunces } from 'next/font/google'
import { TrailHeader, TrailFooter, TrailDetails } from '@/components/marketing/trail/TrailSections'
import { TrailDemo } from '@/components/marketing/trail/TrailDemo'
import styles from '@/components/marketing/trail/trail.module.css'

const display = Fraunces({ subsets: ['latin'], weight: ['600'], variable: '--trail-display' })

export const metadata: Metadata = {
  title: 'LifeQuest | Your life is a game. Time to start playing!',
  description:
    'Your journal, habits, daily plan and tasks all in one place. Get rewarded for showing up and becoming the best version of yourself, one day at a time.',
}

export default function TrailLandingPage() {
  const live = process.env.NEXT_PUBLIC_IS_MVP === 'true'
  return (
    <div
      id="start"
      data-light-surface=""
      className={`trail-mode ${display.variable} ${styles.page}`}
    >
      <TrailHeader live={live} />
      <main>
        <TrailDemo live={live} />
        <TrailDetails live={live} />
      </main>
      <TrailFooter />
    </div>
  )
}
