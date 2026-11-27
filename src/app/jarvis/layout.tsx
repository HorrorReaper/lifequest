import type { Metadata, Viewport } from 'next'
import { Space_Grotesk } from 'next/font/google'
import { JarvisShell } from '@/components/jarvis/JarvisShell'
import { backgroundForDate } from '@/lib/jarvis/backgrounds'
import { getJarvisContext } from '@/lib/jarvis/server'
import './jarvis.css'

const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-jarvis-display' })

export const metadata: Metadata = { title: 'JARVIS – Personal Command Center' }
export const viewport: Viewport = { themeColor: '#05080d' }

export default async function JarvisLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getJarvisContext()
  return (
    <div lang="de" className={display.variable}>
      <JarvisShell background={backgroundForDate(ctx.today)} timezone={ctx.timezone}>
        {children}
      </JarvisShell>
    </div>
  )
}
