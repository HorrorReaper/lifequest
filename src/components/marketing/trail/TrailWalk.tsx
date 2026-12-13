import type { ReactNode } from 'react'
import { Check, CircleCheck, Coins, Flame } from 'lucide-react'
import { AvatarItemArt } from '@/components/profile/AvatarFigure'
import { Button } from '@/components/ui/button'
import type { AvatarItem } from '@/lib/avatar'
import styles from './trail.module.css'

export type WalkStep = 'open' | 'complete' | 'equipped'
interface WalkProps {
  step: WalkStep
  onStep: (step: WalkStep) => void
}

export function DemoCheck({
  label,
  checked,
  disabled,
  onClick,
  children,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button className={styles.check} aria-pressed={checked} disabled={disabled} onClick={onClick}>
      <span aria-hidden="true">{checked && <Check size={16} />}</span>
      <span className="grow">{label}</span>
      <small>{children}</small>
    </button>
  )
}

export function TrailWalk({
  step,
  onStep,
  pack,
  reward,
}: WalkProps & { pack: AvatarItem; reward: { xp: number; coins: number } }) {
  const done = step !== 'open'
  return (
    <>
      <div className={styles.habits}>
        <p className="flex items-center gap-2 font-semibold">
          <Flame size={17} className="text-primary" /> Habits
          <span className="ml-auto text-sm font-medium text-muted-foreground">
            {done ? 2 : 1} of 2 today
          </span>
        </p>
        <div className="mt-2 mb-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
            style={{ width: done ? '100%' : '50%' }}
          />
        </div>
        <DemoCheck
          label="Walk for 20 minutes"
          checked={done}
          disabled={step === 'equipped'}
          onClick={() => onStep(done ? 'open' : 'complete')}
        >
          +{reward.xp} XP
          <br />+{reward.coins} coins
        </DemoCheck>
        <p className="mt-2 ml-1.5 flex items-center gap-4 text-xs text-muted-foreground line-through">
          <Check size={15} />
          Drink water
        </p>
      </div>
      <div className={styles.reward} data-step={step}>
        <AvatarItemArt item={pack} className="size-9 min-[401px]:size-11" />
        <div className="grow">
          <p className="font-semibold lg:text-xl">{pack.name}</p>
          <p className="text-xs text-muted-foreground lg:text-sm">
            {step === 'open'
              ? `${reward.coins} more coins to unlock`
              : step === 'complete'
                ? 'Ready to unlock'
                : 'Equipped'}
          </p>
        </div>
        {step === 'open' && (
          <span className="flex items-center gap-1 text-sm font-semibold text-primary">
            <Coins size={16} className="text-yellow-600" />
            {pack.cost}
          </span>
        )}
        {step === 'complete' && (
          <Button size="sm" className="min-h-11 px-2 text-xs" onClick={() => onStep('equipped')}>
            Equip · {pack.cost} coins
          </Button>
        )}
        {step === 'equipped' && <CircleCheck size={20} className="text-primary" />}
      </div>
    </>
  )
}
