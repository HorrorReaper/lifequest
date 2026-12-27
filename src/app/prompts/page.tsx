import type { Metadata } from 'next'
import Link from 'next/link'

import styles from '@/components/blog/blog.module.css'
import { TrailPage } from '@/components/marketing/trail/TrailPage'
import { PublicPromptsInvite } from '@/components/prompts/PublicPromptsInvite'
import { PROMPT_CATEGORIES, PUBLIC_PROMPTS_PATH } from '@/lib/prompts/categories'
import { LIBRARY_SIZE, publicPromptsIn } from '@/lib/prompts/library'
import { SITE_URL } from '@/lib/site'

const shown = PROMPT_CATEGORIES.reduce((sum, { id }) => sum + publicPromptsIn(id).length, 0)
const title = 'Journaling prompts | LifeQuest'
const description = `${shown} journaling prompts on ${PROMPT_CATEGORIES.length} topics, from stress and gratitude to goals. Free to read, no account needed.`

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${SITE_URL}${PUBLIC_PROMPTS_PATH}` },
  openGraph: { type: 'website', url: `${SITE_URL}${PUBLIC_PROMPTS_PATH}`, title, description },
}

/** /prompts: the topics of the prompt library, for visitors (docs/features/prompt-library.md). */
export default function PublicPromptsPage() {
  const live = process.env.NEXT_PUBLIC_IS_MVP === 'true'
  return (
    <TrailPage live={live}>
      <div className="mx-auto w-[90%] max-w-[1040px] pt-12 pb-20 md:pt-16 md:pb-28">
        <h1 className={styles.title}>Journaling prompts</h1>
        <p className="mt-4 max-w-[640px] text-lg text-muted-foreground">
          Not sure what to write about? Pick a topic and start with one question.
        </p>
        <div className="mt-10 grid gap-x-10 md:grid-cols-2">
          {PROMPT_CATEGORIES.map((category) => (
            <article key={category.id} className="group relative border-t border-border py-7">
              <h2 className={styles.cardTitle}>
                <Link
                  href={`${PUBLIC_PROMPTS_PATH}/${category.slug}`}
                  className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4"
                >
                  {category.title}
                </Link>
              </h2>
              <p className="text-muted-foreground">{publicPromptsIn(category.id)[0].text}</p>
            </article>
          ))}
        </div>
        <PublicPromptsInvite
          live={live}
          title={`All ${LIBRARY_SIZE} prompts are in the app.`}
        />
      </div>
    </TrailPage>
  )
}
