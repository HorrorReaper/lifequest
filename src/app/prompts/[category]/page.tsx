import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

import styles from '@/components/blog/blog.module.css'
import { TrailPage } from '@/components/marketing/trail/TrailPage'
import { PublicPromptsInvite } from '@/components/prompts/PublicPromptsInvite'
import { PROMPT_CATEGORIES, promptCategoryBySlug, PUBLIC_PROMPTS_PATH } from '@/lib/prompts/categories'
import { promptsIn, publicPromptsIn } from '@/lib/prompts/library'
import { SITE_URL } from '@/lib/site'

interface PageProps {
  params: Promise<{ category: string }>
}

// The topics are in the code: whatever was not there at build time does not exist.
export const dynamicParams = false

export function generateStaticParams() {
  return PROMPT_CATEGORIES.map(({ slug }) => ({ category: slug }))
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const category = promptCategoryBySlug((await params).category)
  if (!category) return {}
  const title = `${publicPromptsIn(category.id).length} ${category.publicTitle.toLowerCase()}`
  const description = `${category.description} ${publicPromptsIn(category.id)[0].text}`
  const url = `${SITE_URL}${PUBLIC_PROMPTS_PATH}/${category.slug}`
  return {
    title: `${title} | LifeQuest`,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', url, title, description },
  }
}

/** /prompts/<topic>: the first prompts of a topic. The others are never sent to the browser. */
export default async function PublicPromptCategoryPage({ params }: PageProps) {
  const category = promptCategoryBySlug((await params).category)
  if (!category) notFound()

  const live = process.env.NEXT_PUBLIC_IS_MVP === 'true'
  const prompts = publicPromptsIn(category.id)
  const more = promptsIn(category.id).length - prompts.length

  return (
    <TrailPage live={live}>
      <div className="mx-auto w-[90%] max-w-[700px] pt-8 pb-20 md:pt-12 md:pb-28">
        <Link
          href={PUBLIC_PROMPTS_PATH}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:underline hover:underline-offset-4"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          All topics
        </Link>
        <h1 className={`mt-4 ${styles.title}`}>{category.publicTitle}</h1>
        <p className="mt-4 text-lg text-muted-foreground md:text-xl">
          {category.description} Pick the question that speaks to you and write for five minutes
          without stopping.
        </p>
        {category.note && <p className="mt-4 text-muted-foreground">{category.note}</p>}

        <ol className="mt-8 divide-y divide-border border-y border-border">
          {prompts.map((prompt, index) => (
            <li key={prompt.id} className="flex gap-4 py-5 text-lg leading-snug font-medium md:text-xl">
              <span aria-hidden="true" className="w-7 shrink-0 text-primary tabular-nums">
                {index + 1}
              </span>
              {prompt.text}
            </li>
          ))}
        </ol>

        <PublicPromptsInvite live={live} title={`${more} more on this topic are in the app.`} />

        <section className="mt-14">
          <h2 className={styles.sub}>More topics</h2>
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-1">
            {PROMPT_CATEGORIES.filter(({ id }) => id !== category.id).map((other) => (
              <li key={other.id}>
                <Link
                  href={`${PUBLIC_PROMPTS_PATH}/${other.slug}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 hover:decoration-2"
                >
                  {other.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </TrailPage>
  )
}
