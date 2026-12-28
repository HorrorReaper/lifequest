import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { promptDisplay } from '@/components/prompts/display-font'
import { PromptTopicView } from '@/components/prompts/PromptTopicView'
import { PageHeader } from '@/components/ui/page-header'
import { promptCategoryBySlug, PROMPTS_PATH } from '@/lib/prompts/categories'
import { promptsIn, shuffled } from '@/lib/prompts/library'
import { createClient } from '@/lib/supabase/server'

interface PageProps {
  params: Promise<{ category: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const category = promptCategoryBySlug((await params).category)
  return { title: `${category?.title ?? 'Prompt library'} | LifeQuest` }
}

/** /journal/prompts/<topic>: every prompt of one topic: as cards in random order, and as a list. */
export default async function PromptCategoryPage({ params }: PageProps) {
  const category = promptCategoryBySlug((await params).category)
  if (!category) redirect(PROMPTS_PATH)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const prompts = promptsIn(category.id)
  return (
    <div className="min-h-svh bg-background px-4 pb-24 pt-3 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        <div className="space-y-2">
          <Link
            href={PROMPTS_PATH}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All topics
          </Link>
          <PageHeader title={<span className={promptDisplay}>{category.title}</span>} description={category.description} />
        </div>
        <PromptTopicView prompts={prompts} deck={shuffled(prompts)} />
        {category.note && (
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{category.note}</p>
        )}
      </div>
    </div>
  )
}
