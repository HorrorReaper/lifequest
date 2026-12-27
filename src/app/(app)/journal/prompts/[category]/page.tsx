import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { PromptList } from '@/components/prompts/PromptChoices'
import { PageHeader } from '@/components/ui/page-header'
import { promptCategoryBySlug, PROMPTS_PATH, promptWritePath } from '@/lib/prompts/categories'
import { promptsIn } from '@/lib/prompts/library'
import { createClient } from '@/lib/supabase/server'

interface PageProps {
  params: Promise<{ category: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const category = promptCategoryBySlug((await params).category)
  return { title: `${category?.title ?? 'Prompt library'} | LifeQuest` }
}

/** /journal/prompts/<topic>: every prompt of one topic; a tap opens it for writing. */
export default async function PromptCategoryPage({ params }: PageProps) {
  const category = promptCategoryBySlug((await params).category)
  if (!category) redirect(PROMPTS_PATH)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-svh bg-background px-4 pb-24 pt-5 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-2">
          <Link
            href={PROMPTS_PATH}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All topics
          </Link>
          <PageHeader title={category.title} description={category.description} />
        </div>
        {category.note && (
          <p className="rounded-2xl bg-muted/60 p-4 text-sm leading-6 text-muted-foreground">
            {category.note}
          </p>
        )}
        <PromptList prompts={promptsIn(category.id)} hrefFor={promptWritePath} />
      </div>
    </div>
  )
}
