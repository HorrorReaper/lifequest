import { ArrowRight, ListChecks, Mountain, NotebookPen } from 'lucide-react'
import { DashboardGreeting } from '@/components/dashboard/DashboardGreeting'
import { Button } from '@/components/ui/button'
import { getLevel, getXpProgress } from '@/lib/gamification'
import type { AvatarSlot } from '@/lib/avatar'
import { StepTrail } from '../StepTrail'
import { Reveal } from '../Reveal'
import { EVENING_XP } from '../evening-review'
import { DemoCheck } from './TrailWalk'
import type { Reflection } from './ReflectionDialog'
import styles from './trail.module.css'

interface Props {
  taskDone: boolean
  onTask: () => void
  reflection: Reflection | null
  onJournal: () => void
  totalXp: number
  equippedItems: Record<AvatarSlot, string | null>
}

export function TrailDay({
  taskDone,
  onTask,
  reflection,
  onJournal,
  totalXp,
  equippedItems,
}: Props) {
  const level = getLevel(totalXp)
  const { pct, next } = getXpProgress(totalXp)
  const steps = [
    {
      title: 'Write',
      id: 'how-write',
      scene: { kind: 'break', title: 'Write', until: '20:00' },
      caption: 'How was your day?',
      body: 'Pick a morning briefing, an evening review or a weekly review. You can also build your own journal template.',
      content: (
        <>
          <p className={styles.label}>
            <NotebookPen size={17} /> Evening Review
          </p>
          <h4 className={styles.title}>What was my biggest win today?</h4>
          <p className="mb-4 max-h-20 overflow-auto whitespace-pre-wrap">
            {reflection?.win.value_text ??
              'Six questions to look back on today and choose a focus for tomorrow.'}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Button className="min-h-11" onClick={onJournal}>
              {reflection ? 'Read your reflection' : 'Try a reflection'}
            </Button>
            <span>
              {reflection && 'Saved · '}+{EVENING_XP} XP
            </span>
          </div>
        </>
      ),
    },
    {
      title: 'Complete',
      id: 'how-complete',
      scene: { kind: 'office', title: 'Complete', until: '15:30' },
      caption: taskDone ? 'All done!' : 'One task left.',
      body: 'Finish a journal entry, complete a task or check off a habit to earn XP for what you do in real life.',
      content: (
        <>
          <p className={styles.label}>
            <ListChecks size={17} /> Tasks
          </p>
          <h4 className={styles.title}>One task at a time</h4>
          <p>Finish your focus block with a quick update.</p>
          <DemoCheck label="Send the project update" checked={taskDone} onClick={onTask}>
            +5 XP
          </DemoCheck>
        </>
      ),
    },
    {
      title: 'Level up',
      id: 'how-level-up',
      scene: undefined,
      caption: 'Onward!',
      body: 'Level up your character and build skills as you keep showing up. Spend the coins you earn on gear for your hiker.',
      content: (
        <>
          <p className={styles.label}>
            <Mountain size={17} /> Your character
          </p>
          <h4 className={styles.title}>Level {level}</h4>
          <p aria-live="polite">
            {next - totalXp} XP to level {level + 1}
          </p>
          <div className="my-5 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: pct + '%' }}
            />
          </div>
        </>
      ),
    },
  ] as const

  return (
    <section id="how" className={styles.band}>
      <div className={styles.day}>
        <Reveal>
          <h2 className="text-center">How it works</h2>
        </Reveal>
        <StepTrail
          variant="trail"
          steps={steps.map((step, index) => {
            const nextStep = steps[index + 1]
            return {
              id: step.id,
              copy: (
                <div className={styles.stepCopy}>
                  <p className={styles.eyebrow}>Step {index + 1}</p>
                  <h3>{step.title}</h3>
                  <p className={styles.sub}>{step.body}</p>
                </div>
              ),
              preview: (
                <div className={styles.dayCard}>
                  <DashboardGreeting
                    username={null}
                    equippedItems={equippedItems}
                    caption={step.caption}
                    scene={step.scene}
                    progress={{ done: 2, total: 2, stage: 2 }}
                  />
                  <div className={styles.dayText}>
                    {step.content}
                    <div className="mt-auto flex items-center justify-between gap-2 text-sm">
                      <span>{totalXp} XP</span>
                      <a
                        className={styles.action}
                        href={nextStep ? '#' + nextStep.id : '#start'}
                        aria-label={nextStep ? 'Next to ' + nextStep.title : undefined}
                      >
                        {nextStep ? 'Next' : 'View my hiker'}
                        <ArrowRight size={16} />
                      </a>
                    </div>
                  </div>
                </div>
              ),
            }
          })}
        />
      </div>
    </section>
  )
}
