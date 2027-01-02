import type { Metadata } from 'next'
import { TrailDemo } from '@/components/marketing/trail/TrailDemo'
import { TrailPage } from '@/components/marketing/trail/TrailPage'
import { TrailDetails } from '@/components/marketing/trail/TrailSections'
import { SITE_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'LifeQuest | Your life is a game. Time to start playing!',
  description:
    'Your journal, habits, daily plan and tasks all in one place. Get rewarded for showing up and becoming the best version of yourself, one day at a time.',
  alternates: { canonical: `${SITE_URL}/` },
}

export default function TrailLandingPage() {
  const live = process.env.NEXT_PUBLIC_IS_MVP === 'true'
  return (
    <TrailPage live={live}>
      <TrailDemo live={live} />
      <TrailDetails live={live} />
    </TrailPage>
  )
}
