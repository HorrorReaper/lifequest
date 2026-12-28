import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { promptDisplay } from '@/components/prompts/display-font'
import { PromptTopicGrid } from '@/components/prompts/PromptChoices'
import { PageHeader } from '@/components/ui/page-header'
import { promptCategoryPath } from '@/lib/prompts/categories'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Prompt library | LifeQuest' }

/** /journal/prompts: the prompt library's topics (docs/features/prompt-library.md). */
export default async function PromptLibraryPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-svh bg-background px-4 pb-24 pt-5 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="space-y-2">
          <Link
            href="/journal"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Journal
          </Link>
          <PageHeader title={<span className={promptDisplay}>Prompt library</span>} description="What would you like to write about?" />
        </div>
        <PromptTopicGrid hrefFor={promptCategoryPath} />
      </div>
    </div>
  )
}
