'use client'

import type { ComponentProps } from 'react'
import { DialogContent } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/**
 * Dialog content for JARVIS screens. Dialogs portal to <body>, outside the themed shell,
 * so this carries the theme itself. The backdrop has no blur: backdrop-filter is too
 * expensive for the kiosk's GPU and would smear the countdown behind it.
 */
export function JarvisDialogContent({ className, ...props }: ComponentProps<typeof DialogContent>) {
  return (
    <DialogContent
      data-jarvis-theme="cyan"
      showCloseButton={false}
      overlayClassName="bg-black/60 backdrop-blur-none supports-backdrop-filter:backdrop-blur-none"
      className={cn('border border-[var(--jv-edge)] bg-[var(--jv-bg)] text-[var(--jv-text)] ring-0 sm:max-w-lg', className)}
      {...props}
    />
  )
}
