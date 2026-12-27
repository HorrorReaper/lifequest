import Link from 'next/link'
import { CircleCheck, Footprints, Map, Plus } from 'lucide-react'
import { AvatarHead, STARTER_OUTFIT } from '@/components/profile/AvatarFigure'
import { Reveal } from '../Reveal'
import { TrailClosingScene } from './TrailClosingScene'
import { TrailAccess } from './TrailAccess'
import styles from './trail.module.css'

function Brand() {
  return (
    <Link className={styles.brand} href="/#start">
      LifeQuest
    </Link>
  )
}

/** The founder's figure in a small circle, next to their name. */
export function FounderAvatar() {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#fff3dc]"
    >
      <AvatarHead equippedItems={STARTER_OUTFIT} className="size-6" />
    </span>
  )
}

export function TrailHeader({ live, blog }: { live: boolean; blog: boolean }) {
  return (
    <header className="border-b border-border/50">
      <div className={styles.top}>
        <Brand />
        <nav className="ml-auto hidden items-center gap-[clamp(18px,2.5vw,36px)] text-sm font-medium min-[901px]:flex lg:text-base">
          {/* With the slash, so they also lead back from the blog. */}
          <Link href="/#how">How it works</Link>
          <Link href="/#features">Features</Link>
          <Link href="/#roadmap">Roadmap</Link>
          <Link href="/#faq">FAQ</Link>
          <Link href="/prompts">Prompts</Link>
          {blog && <Link href="/blog">Blog</Link>}
        </nav>
        {live && (
          <Link className="ml-auto text-sm font-medium min-[901px]:ml-0" href="/login">
            Log in
          </Link>
        )}
        <TrailAccess live={live} cta="nav" />
      </div>
    </header>
  )
}

const milestones = [
  {
    icon: CircleCheck,
    status: 'Available',
    title: 'Your daily toolkit',
    body: 'Plan your day, build habits, write in your journal and unlock gear with coins.',
  },
  {
    icon: Footprints,
    status: 'In progress',
    title: 'More challenges',
    body: 'Follow a series of small daily tasks toward a goal, one day at a time.',
  },
  {
    icon: Map,
    status: 'Planned',
    title: 'Beyond the trail',
    body: 'Native mobile apps and ways to share your wins with friends.',
  },
]

const questions = [
  [
    'How much does LifeQuest cost?',
    'LifeQuest is free during the beta. No credit card or trial period is required.',
  ],
  [
    'Can I use it on my phone?',
    'Yes. LifeQuest runs in your phone’s browser and on desktop. Native apps are on the roadmap.',
  ],
  [
    'What happens to my demo progress?',
    'The demo uses sample data. Your changes and any reflection you write stay on this page and disappear when you reload. They won’t transfer to an account.',
  ],
]

export function TrailDetails({ live }: { live: boolean }) {
  return (
    <>
      <section className={styles.mission}>
        <Reveal>
          <blockquote>
            “Journaling and self-reflection are the most powerful tools I’ve found — but only next
            to the tasks, habits and daily plans they are meant to change.”
          </blockquote>
          <p className="mt-8 flex flex-wrap items-center justify-center gap-2 text-sm">
            <FounderAvatar />
            <strong>Patrick Eger</strong>
            <span className="text-[#d4dfca]">Founder of LifeQuest</span>
          </p>
        </Reveal>
      </section>
      <section id="roadmap" className={styles.columns}>
        <Reveal>
          <p className={styles.eyebrow}>Roadmap</p>
          <h2>On the trail ahead.</h2>
        </Reveal>
        <div className="divide-y divide-border">
          {milestones.map(({ icon: Icon, status, title, body }, index) => (
            <article key={title} className="py-6 first:pt-0 last:pb-0">
              <Reveal delay={index * 55}>
                <p className={styles.label}>
                  <Icon size={18} />
                  {status}
                </p>
                <h3 className={styles.title}>{title}</h3>
                <p className="text-muted-foreground">{body}</p>
              </Reveal>
            </article>
          ))}
        </div>
      </section>
      <section id="faq" className={styles.band}>
        <Reveal className={styles.columns}>
          <div>
            <p className={styles.eyebrow}>FAQ</p>
            <h2>Before you start.</h2>
          </div>
          <div className="divide-y divide-border">
            {questions.map(([question, answer]) => (
              <details key={question} className="group py-5 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium tracking-tight md:text-lg">
                  {question}
                  <Plus size={19} className="shrink-0 group-open:rotate-45" />
                </summary>
                <p className="mt-4 text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </Reveal>
      </section>
      <section className="bg-[#e2efe0] pt-[clamp(65px,7.5vw,110px)] text-center">
        <Reveal className="mx-auto w-9/10">
          <h2>Start with one small habit.</h2>
          <p className="mt-4 mb-6 text-primary md:text-lg">
            {live
              ? 'Free during beta. No credit card required.'
              : 'Get an email when LifeQuest is ready for you.'}
          </p>
          <TrailAccess live={live} cta="closing" />
        </Reveal>
        <TrailClosingScene />
      </section>
    </>
  )
}

export function TrailFooter({ blog }: { blog: boolean }) {
  return (
    <footer className={styles.footer}>
      <Brand />
      <span className="mr-auto">© 2026</span>
      <div className="flex flex-wrap gap-x-4 gap-y-2 md:gap-x-6">
        <Link href="/prompts">Prompts</Link>
        {blog && <Link href="/blog">Blog</Link>}
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href="mailto:legal@lifequest.app">Contact</a>
      </div>
    </footer>
  )
}
