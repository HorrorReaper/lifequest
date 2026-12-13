'use client'

import Link from 'next/link'
import { useState } from 'react'
import { trackLandingCta, type LandingCta } from '@/lib/landing-tracker'
import { Button } from '@/components/ui/button'
import WaitlistModal from '@/components/waitlist/WaitlistModal'
import styles from './trail.module.css'

export function TrailAccess({ live, cta }: { live: boolean; cta: LandingCta }) {
  const [open, setOpen] = useState(false)

  if (live)
    return (
      <Link
        className={styles.primary}
        href="/login?mode=signup"
        onClick={() => trackLandingCta(cta)}
      >
        Start for free
      </Link>
    )
  return (
    <>
      <Button
        className={styles.primary}
        aria-haspopup="dialog"
        onClick={() => {
          trackLandingCta(cta)
          setOpen(true)
        }}
      >
        Join the waitlist
      </Button>
      <WaitlistModal variant="trail" source={cta} open={open} onClose={() => setOpen(false)} />
    </>
  )
}
