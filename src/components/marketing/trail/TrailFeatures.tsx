import { useState, type ReactNode } from 'react'
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Compass,
  Flame,
  MessageCircleQuestion,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { FIELD_REGISTRY } from '@/lib/field-registry'
import { insightTypeLabel } from '@/lib/insights'
import {
  MetricsPanel,
  PlannerPanel,
  ReflectionPanel,
  StreakPanel,
  TemplatesPanel,
  ToolsPanel,
} from '../ProductPanels'
import { Reveal } from '../Reveal'
import type { Reflection } from './ReflectionDialog'
import styles from './trail.module.css'

interface DailyAnswer {
  question: string
  answer: string
}
interface Props {
  reflection: Reflection | null
  onJournal: () => void
  daily: DailyAnswer | null
  onDaily: (value: DailyAnswer) => void
}

function Feature({
  title,
  icon: Icon,
  children,
  preview,
}: {
  title: string
  icon: typeof BookOpen
  children: ReactNode
  preview: ReactNode
}) {
  return (
    <article className={styles.feature}>
      <Reveal>
        <Icon aria-hidden="true" className="mb-4 size-7 text-primary" />
        <h3>{title}</h3>
        {children}
      </Reveal>
      <Reveal className={styles.shot} delay={65}>
        {preview}
      </Reveal>
    </article>
  )
}

const inputTypes = FIELD_REGISTRY.filter((field) => !field.isDisplayOnly).length

const slots = [
  { start: '08:30', end: '08:50' },
  { start: '12:30', end: '12:50' },
  { start: '17:00', end: '17:20' },
]

export function TrailFeatures({ reflection, onJournal, daily, onDaily }: Props) {
  const [slot, setSlot] = useState(0)
  const [question, setQuestion] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const answer = (question && drafts[question]) || ''
  const marked = Object.values(reflection ?? {}).filter(
    (field) => field.insight_type && field.value_text,
  )
  return (
    <section id="features" className={styles.features}>
      <Reveal>
        <h2 className="text-center">Features</h2>
      </Reveal>
      <Feature title="A journal that fits you" icon={BookOpen} preview={<TemplatesPanel />}>
        <p>
          Start with a built-in template or build your own from {inputTypes} input types. Mix mood
          check-ins, sliders, ratings and checklists with a habit tracker or day planner inside the
          same entry.
        </p>
        <p>Each template has its own XP reward, from a quick insight to a full weekly review.</p>
        <button className={styles.action} onClick={onJournal}>
          {reflection ? 'Read Evening Review' : 'Try Evening Review'} <ArrowRight size={17} />
        </button>
      </Feature>
      <Feature title="Habits that reward consistency" icon={Flame} preview={<StreakPanel />}>
        <p>
          The longer you keep a streak going, the more XP you earn for each check-in. A habit that
          starts at 10 XP can earn up to twice as much.
        </p>
      </Feature>
      <Feature
        title="A new question every day"
        icon={MessageCircleQuestion}
        preview={<ReflectionPanel onWrite={setQuestion} saved={daily} />}
      >
        <p>
          Take a closer look at your habits, your choices and the way you spend your day. Answer
          today’s prompt, try another one or revisit past questions in your library.
        </p>
      </Feature>
      <Feature title="Tools & resources" icon={Compass} preview={<ToolsPanel />}>
        <p>
          Explore practical tools for building habits and tracking progress. Map out your vision,
          challenge a limiting belief, audit your time or break a goal into smaller steps.
        </p>
      </Feature>
      <Feature title="Metrics & learnings" icon={ChartNoAxesCombined} preview={<MetricsPanel />}>
        <p>
          Turn on “Track as metric” for a number field, set a target and follow the trend on your
          dashboard.
        </p>
        <p>
          Mark answers as learnings, problems, ideas, decisions or wins. Find them again in a
          searchable library.
        </p>
        {marked.map((field) => (
          <blockquote key={field.field_id} className={styles.saved}>
            <span>{insightTypeLabel(field.insight_type!)} · Evening Review</span>“{field.value_text}
            ”
          </blockquote>
        ))}
      </Feature>
      <Feature
        title="Tasks & day planner"
        icon={CalendarDays}
        preview={<PlannerPanel walkTime={slots[slot].start} />}
      >
        <p>
          Capture a task in your journal or on its own, give it a priority and check it off on your
          dashboard for XP. Unfinished tasks roll over to tomorrow.
        </p>
        <p>
          Block out tomorrow while you review today. Try giving your walk a spot between working
          hours.
        </p>
        <div className={styles.slots} role="group" aria-label="Schedule a walk">
          {slots.map(({ start }, i) => (
            <button key={start} aria-pressed={i === slot} onClick={() => setSlot(i)}>
              {start}
            </button>
          ))}
        </div>
        <span aria-live="polite" className="text-sm text-primary">
          {slots[slot].start} – {slots[slot].end}
        </span>
      </Feature>
      <Dialog
        open={question !== null}
        onOpenChange={(open) => {
          if (!open) setQuestion(null)
        }}
      >
        <DialogContent
          data-light-surface=""
          className="trail-mode max-h-[90dvh] overflow-y-auto rounded-3xl p-6 sm:max-w-md"
        >
          <DialogTitle className="pr-6 text-xl font-semibold text-primary">
            Daily reflection
          </DialogTitle>
          <DialogDescription>Demo only. Your entry disappears when you reload.</DialogDescription>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (!daily && question && answer.trim()) onDaily({ question, answer: answer.trim() })
              setQuestion(null)
            }}
          >
            <label className="grid gap-2 font-medium">
              {question}
              <Textarea
                className="min-h-32 font-normal"
                required
                maxLength={600}
                readOnly={!!daily}
                value={daily?.answer ?? answer}
                onChange={(event) => {
                  if (question) setDrafts({ ...drafts, [question]: event.target.value })
                }}
              />
            </label>
            <Button type="submit" disabled={!daily && !answer.trim()}>
              {daily ? 'Done' : 'Save answer · +10 XP'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}
