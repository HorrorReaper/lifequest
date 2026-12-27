'use client'

import { AvatarHead } from '@/components/profile/AvatarFigure'
import { getDefaultAvatarState } from '@/lib/avatar'
import { HAIR_COLORS, HAIR_STYLES, SKIN_TONES, type AvatarLook } from '@/lib/avatar-look'
import { cn } from '@/lib/utils'

const BARE = getDefaultAvatarState().equippedItems

interface AvatarLookPickerProps {
  value: AvatarLook
  onChange: (next: AvatarLook) => void
  disabled?: boolean
}

/** One row of round colour buttons, for skin and hair. */
function Swatches<T extends string>({
  label,
  options,
  value,
  onSelect,
  disabled,
}: {
  label: string
  options: readonly { id: T; label: string; color: string }[]
  value: T
  onSelect: (id: T) => void
  disabled: boolean
}) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex justify-between gap-1 sm:justify-start sm:gap-3">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-label={option.label}
            aria-pressed={option.id === value}
            disabled={disabled}
            onClick={() => onSelect(option.id)}
            className={cn(
              'flex size-11 items-center justify-center rounded-full border-2 transition-colors',
              'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
              option.id === value ? 'border-primary' : 'border-transparent enabled:hover:border-primary/40'
            )}
          >
            <span
              aria-hidden="true"
              className="size-8 rounded-full border border-foreground/15"
              style={{ backgroundColor: option.color }}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Skin, hairstyle and hair colour of the avatar; for onboarding and the
 * profile. Each hairstyle is shown on a head with the chosen colours.
 */
export function AvatarLookPicker({ value, onChange, disabled = false }: AvatarLookPickerProps) {
  return (
    <div className="space-y-4">
      <Swatches
        label="Skin"
        options={SKIN_TONES}
        value={value.skin}
        onSelect={(skin) => onChange({ ...value, skin })}
        disabled={disabled}
      />
      <div role="group" aria-label="Hair" className="space-y-1.5">
        <p className="text-sm font-medium">Hair</p>
        <div className="grid grid-cols-4 gap-2">
          {HAIR_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              aria-pressed={style.id === value.hair}
              disabled={disabled}
              onClick={() => onChange({ ...value, hair: style.id })}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-2xl border bg-card px-1 pt-1.5 pb-2 text-xs font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
                style.id === value.hair
                  ? 'border-primary bg-primary/10 ring-1 ring-primary'
                  : 'enabled:hover:border-primary/40'
              )}
            >
              <span aria-hidden="true">
                <AvatarHead
                  equippedItems={{ ...BARE, look: { ...value, hair: style.id } }}
                  className="size-12"
                />
              </span>
              {style.label}
            </button>
          ))}
        </div>
      </div>
      <Swatches
        label="Hair color"
        options={HAIR_COLORS}
        value={value.hairColor}
        onSelect={(hairColor) => onChange({ ...value, hairColor })}
        disabled={disabled || value.hair === 'none'}
      />
    </div>
  )
}
