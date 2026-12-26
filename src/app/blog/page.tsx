import type { Metadata } from 'next'

import { ArticleCard } from '@/components/blog/ArticleCard'
import styles from '@/components/blog/blog.module.css'
import { TrailPage } from '@/components/marketing/trail/TrailPage'
import { listArticles } from '@/lib/blog'
import { SITE_URL } from '@/lib/site'

const title = 'Blog | LifeQuest'
const description = 'Practical articles on journaling, habits and planning your days.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${SITE_URL}/blog` },
  openGraph: { type: 'website', url: `${SITE_URL}/blog`, title, description },
}

export default function BlogPage() {
  const [latest, ...others] = listArticles()
  return (
    <TrailPage live={process.env.NEXT_PUBLIC_IS_MVP === 'true'}>
      <div className="mx-auto w-[90%] max-w-[1040px] pt-12 pb-20 md:pt-16 md:pb-28">
        <h1 className={styles.title}>Blog</h1>
        <p className="mt-4 text-lg text-muted-foreground">{description}</p>
        {latest ? (
          <div className="mt-10 space-y-14">
            <ArticleCard article={latest} variant="lead" />
            {others.length > 0 && (
              <div className="grid gap-x-9 gap-y-12 md:grid-cols-2">
                {others.map((article) => (
                  <ArticleCard key={article.slug} article={article} />
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="mt-10 text-lg">The first article is on its way.</p>
        )}
      </div>
    </TrailPage>
  )
}
