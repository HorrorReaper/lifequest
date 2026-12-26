import Image from 'next/image'
import Link from 'next/link'

import type { Article } from '@/lib/blog'
import { formatDateOnly } from '@/lib/dates'
import { cn } from '@/lib/utils'
import styles from './blog.module.css'

export function articleDate(date: string) {
  return formatDateOnly(date, { month: 'long', day: 'numeric', year: 'numeric' })
}

export function DraftBadge() {
  return (
    <span className="ml-2 rounded-full bg-[#f3dfb8] px-2 py-0.5 text-xs font-semibold text-[#6b430f]">
      Draft
    </span>
  )
}

interface ArticleCardProps {
  article: Article
  /** `lead`: the large newest article. `compact`: image, topic and title only. */
  variant?: 'lead' | 'card' | 'compact'
}

/** An article in a list. The title is the link; it covers the whole card. */
export function ArticleCard({ article, variant = 'card' }: ArticleCardProps) {
  const lead = variant === 'lead'
  const Title = variant === 'compact' ? 'h3' : 'h2'
  return (
    <article
      className={cn('group relative', lead && 'grid items-center gap-5 md:grid-cols-[1.15fr_1fr] md:gap-9')}
    >
      <Image
        src={article.cover.src}
        width={article.cover.width}
        height={article.cover.height}
        // The title next to it says what the article is about.
        alt=""
        loading={lead ? 'eager' : 'lazy'}
        sizes={lead ? '(min-width: 1080px) 540px, 92vw' : '(min-width: 768px) 480px, 92vw'}
        className="aspect-video w-full rounded-2xl object-cover"
      />
      <div className={lead ? undefined : 'mt-4'}>
        <p className={styles.topic}>
          {article.topic}
          {article.draft && <DraftBadge />}
        </p>
        <Title className={cn(styles.cardTitle, lead && styles.leadTitle, variant === 'compact' && styles.compactTitle)}>
          <Link href={`/blog/${article.slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
            {article.title}
          </Link>
        </Title>
        {variant !== 'compact' && (
          <>
            <p className="text-muted-foreground">{article.description}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {`${articleDate(article.date)} · ${article.minutes} min read`}
            </p>
          </>
        )}
      </div>
    </article>
  )
}
