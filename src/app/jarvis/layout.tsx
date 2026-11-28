import type { Metadata, Viewport } from 'next'
import { unstable_rethrow } from 'next/navigation'
import { Space_Grotesk } from 'next/font/google'
import { JarvisShell } from '@/components/jarvis/JarvisShell'
import { backgroundForDate } from '@/lib/jarvis/backgrounds'
import { dateInTimezone } from '@/lib/dates'
import { getJarvisContext } from '@/lib/jarvis/server'
import './jarvis.css'

const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-jarvis-display' })

export const metadata: Metadata = { title: 'JARVIS – Personal Command Center' }
export const viewport: Viewport = { themeColor: '#05080d' }

const FALLBACK_TIMEZONE = 'UTC'

export default async function JarvisLayout({ children }: { children: React.ReactNode }) {
  // error.tsx does not wrap its own segment's layout, so a failed snapshot load must not
  // escape here: the kiosk would show a blank error page. Next control-flow errors (the
  // login redirect) still propagate. For anything else the shell renders with fallbacks;
  // the page calls getJarvisContext() again, React's cache() replays the same rejection
  // there, and error.tsx shows its retry screen inside the shell.
  let timezone = FALLBACK_TIMEZONE
  const renderedAt = new Date()
  let today = dateInTimezone(renderedAt, FALLBACK_TIMEZONE)
  let serverNow = renderedAt.getTime()
  try {
    const ctx = await getJarvisContext()
    timezone = ctx.timezone
    today = ctx.today
    serverNow = ctx.serverNow
  } catch (error) {
    unstable_rethrow(error)
    console.error('[jarvis] layout could not load the snapshot', error)
  }

  return (
    <div lang="de" className={display.variable}>
      <JarvisShell background={backgroundForDate(today)} timezone={timezone} serverNow={serverNow}>
        {children}
      </JarvisShell>
    </div>
  )
}
