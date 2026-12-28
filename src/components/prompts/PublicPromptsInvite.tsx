import styles from '@/components/blog/blog.module.css'
import { TrailAccess } from '@/components/marketing/trail/TrailAccess'

/** Below the public prompts: what the app adds, and the way in. */
export function PublicPromptsInvite({ live, title }: { live: boolean; title: string }) {
  return (
    <aside className="mt-14 flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-[#e2efe0] p-6 md:p-8">
      <div>
        <h2 className={styles.sub}>{title}</h2>
        <p className="mt-2 text-primary">
          {live
            ? 'Pick one, write your answer and find it again later. Free during beta.'
            : 'Get an email when LifeQuest is ready for you.'}
        </p>
      </div>
      <TrailAccess live={live} cta="prompts" />
    </aside>
  )
}
