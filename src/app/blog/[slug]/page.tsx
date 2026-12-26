import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

import { ArticleBody } from '@/components/blog/ArticleBody'
import { ArticleCard, articleDate, DraftBadge } from '@/components/blog/ArticleCard'
import styles from '@/components/blog/blog.module.css'
import { TrailAccess } from '@/components/marketing/trail/TrailAccess'
import { TrailPage } from '@/components/marketing/trail/TrailPage'
import { FounderAvatar } from '@/components/marketing/trail/TrailSections'
import { furtherReading, listArticles, type Article } from '@/lib/blog'
import { SITE_URL } from '@/lib/site'

const AUTHOR = 'Patrick Eger'

interface ArticlePageProps {
  params: Promise<{ slug: string }>
}

// The articles are files in the repository: whatever was not there when the
// site was built does not exist.
export const dynamicParams = false

export function generateStaticParams() {
  return listArticles().map(({ slug }) => ({ slug }))
}

async function loadArticle(params: ArticlePageProps['params']) {
  const { slug } = await params
  const all = listArticles()
  return { article: all.find((article) => article.slug === slug), all }
}

const addressOf = (article: Article) => `${SITE_URL}/blog/${article.slug}`

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { article } = await loadArticle(params)
  if (!article) return {}
  const { title, description, cover } = article
  const image = { url: SITE_URL + cover.src, width: cover.width, height: cover.height, alt: cover.alt }
  return {
    title: `${title} | LifeQuest`,
    description,
    authors: [{ name: AUTHOR }],
    alternates: { canonical: addressOf(article) },
    openGraph: {
      type: 'article',
      url: addressOf(article),
      title,
      description,
      siteName: 'LifeQuest',
      publishedTime: article.date,
      modifiedTime: article.updated ?? article.date,
      authors: [AUTHOR],
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
    ...(article.draft ? { robots: { index: false } } : {}),
  }
}

function structuredData(article: Article) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.description,
    image: SITE_URL + article.cover.src,
    datePublished: article.date,
    dateModified: article.updated ?? article.date,
    author: { '@type': 'Person', name: AUTHOR },
    publisher: { '@type': 'Organization', name: 'LifeQuest', url: SITE_URL },
    mainEntityOfPage: addressOf(article),
  }).replace(/</g, '\\u003c')
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { article, all } = await loadArticle(params)
  if (!article) notFound()

  const live = process.env.NEXT_PUBLIC_IS_MVP === 'true'
  const more = furtherReading(article, all)

  return (
    <TrailPage live={live}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(article) }} />
      <div className="mx-auto w-[90%] max-w-[700px] pt-8 pb-20 md:pt-12 md:pb-28">
        <article>
          <Link
            href="/blog"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:underline hover:underline-offset-4"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All articles
          </Link>
          <p className={`mt-4 ${styles.topic}`}>
            {article.topic}
            {article.draft && <DraftBadge />}
          </p>
          <h1 className={`mt-2 ${styles.title}`}>{article.title}</h1>
          <p className="mt-4 text-lg text-muted-foreground md:text-xl">{article.description}</p>
          <div className="mt-6 flex items-center gap-3 text-sm">
            <FounderAvatar />
            <div>
              <p className="font-semibold">{AUTHOR}</p>
              <p className="text-muted-foreground">
                {`${articleDate(article.date)} · ${article.minutes} min read`}
                {article.updated && ` · Updated on ${articleDate(article.updated)}`}
              </p>
            </div>
          </div>
          <Image
            src={article.cover.src}
            width={article.cover.width}
            height={article.cover.height}
            alt={article.cover.alt}
            loading="eager"
            fetchPriority="high"
            sizes="(min-width: 760px) 700px, 90vw"
            className="mt-8 mb-9 aspect-video w-full rounded-2xl object-cover"
          />
          <ArticleBody slug={article.slug} body={article.body} />
        </article>

        <aside className="mt-14 flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-[#e2efe0] p-6 md:p-8">
          <div>
            <h2 className={styles.sub}>Start with one small habit.</h2>
            <p className="mt-2 text-primary">
              {live
                ? 'Free during beta. No credit card required.'
                : 'Get an email when LifeQuest is ready for you.'}
            </p>
          </div>
          <TrailAccess live={live} cta="blog" />
        </aside>

        {more.length > 0 && (
          <section className="mt-14">
            <h2 className={styles.sub}>Keep reading</h2>
            <div className="mt-6 grid gap-8 md:grid-cols-2">
              {more.map((other) => (
                <ArticleCard key={other.slug} article={other} variant="compact" />
              ))}
            </div>
          </section>
        )}
      </div>
    </TrailPage>
  )
}
