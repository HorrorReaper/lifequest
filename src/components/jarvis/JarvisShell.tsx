import Image from 'next/image'
import { Toaster } from '@/components/ui/sonner'
import type { JarvisBackground } from '@/lib/jarvis/backgrounds'
import { AutoRefresh } from './AutoRefresh'
import { NavRail } from './NavRail'
import { NightMode } from './NightMode'

export function JarvisShell({
  background,
  timezone,
  serverNow,
  children,
}: {
  background: JarvisBackground | null
  timezone: string
  /** Server clock at render time; seeds the night-mode clock. */
  serverNow: number
  children: React.ReactNode
}) {
  return (
    <div data-jarvis-theme="cyan" className="flex min-h-svh items-center justify-center">
      <div className="relative flex h-[600px] w-[1024px] overflow-hidden">
        {background && (
          <Image src={background.src} alt={background.alt} fill preload sizes="1024px" className="object-cover" />
        )}
        {/* Readability scrim; colours come from the theme tokens. */}
        <div aria-hidden="true" className="jv-scrim absolute inset-0" />
        <div className="relative z-10 flex h-full w-full">
          <NavRail />
          <main className="relative h-full flex-1 overflow-hidden">{children}</main>
        </div>
        <Toaster position="top-center" />
        <AutoRefresh timezone={timezone} />
        <NightMode timezone={timezone} serverNow={serverNow} />
      </div>
    </div>
  )
}
