import type { ReactNode } from 'react'
import { Fraunces } from 'next/font/google'

import { TrailFooter, TrailHeader } from '@/components/marketing/trail/TrailSections'
import { listArticles } from '@/lib/blog'
import styles from './trail.module.css'

const display = Fraunces({ subsets: ['latin'], weight: ['600'], variable: '--trail-display' })

/**
 * The frame of every public Trail page: colours, headline font, header and
 * footer. The blog is linked as soon as it has an article to show.
 */
export function TrailPage({ live, children }: { live: boolean; children: ReactNode }) {
  const blog = listArticles().length > 0
  return (
    <div id="start" data-light-surface="" className={`trail-mode ${display.variable} ${styles.page}`}>
      <TrailHeader live={live} blog={blog} />
      <main>{children}</main>
      <TrailFooter blog={blog} />
    </div>
  )
}
