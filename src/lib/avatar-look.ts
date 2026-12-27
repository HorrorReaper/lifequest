/**
 * What the avatar looks like under its gear: skin tone, hairstyle and hair
 * colour. Free, chosen in onboarding and changed on the profile. The art is in
 * `src/components/profile/avatar-hair.tsx`.
 *
 * Stored under `look` in `avatar_states.equipped_items`, next to the gear, so
 * it reaches every place that draws the avatar without a query or a prop of
 * its own. The ids are stored: never reuse one for something else.
 */

export const SKIN_TONES = [
  { id: 'fair', label: 'Fair', color: '#F9DFC9', cheek: '#F2A99A', ink: '#2D2924' },
  { id: 'light', label: 'Light', color: '#F1C9A5', cheek: '#F2A99A', ink: '#2D2924' },
  { id: 'tan', label: 'Tan', color: '#DBA67A', cheek: '#DE8468', ink: '#2D2924' },
  { id: 'brown', label: 'Brown', color: '#B97F54', cheek: '#C4604A', ink: '#241A14' },
  { id: 'dark', label: 'Dark', color: '#8F5D3D', cheek: '#A8452F', ink: '#1A110C' },
  { id: 'deep', label: 'Deep', color: '#6E452E', cheek: '#93402C', ink: '#120A07' },
] as const
export type SkinTone = (typeof SKIN_TONES)[number]

export const HAIR_STYLES = [
  { id: 'short', label: 'Short' },
  { id: 'curly', label: 'Curly' },
  { id: 'afro', label: 'Afro' },
  { id: 'bob', label: 'Bob' },
  { id: 'long', label: 'Long' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'bun', label: 'Bun' },
  { id: 'none', label: 'No hair' },
] as const
export type HairStyleId = (typeof HAIR_STYLES)[number]['id']

export const HAIR_COLORS = [
  { id: 'black', label: 'Black', color: '#2A2422' },
  { id: 'brown', label: 'Brown', color: '#5A4030' },
  { id: 'chestnut', label: 'Chestnut', color: '#8C5A35' },
  { id: 'red', label: 'Red', color: '#B9552B' },
  { id: 'blonde', label: 'Blonde', color: '#DDB565' },
  { id: 'grey', label: 'Grey', color: '#A8A39B' },
] as const

export interface AvatarLook {
  skin: SkinTone['id']
  hair: HairStyleId
  hairColor: (typeof HAIR_COLORS)[number]['id']
}

/** The hiker as it was drawn before looks could be chosen. */
export const DEFAULT_LOOK: AvatarLook = { skin: 'light', hair: 'short', hairColor: 'brown' }

function known<T extends string>(options: readonly { id: T }[], value: unknown, fallback: T): T {
  return options.find((option) => option.id === value)?.id ?? fallback
}

/** A stored look; whatever is missing or unknown falls back to the default. */
export function parseAvatarLook(value: unknown): AvatarLook {
  const stored = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  return {
    skin: known(SKIN_TONES, stored.skin, DEFAULT_LOOK.skin),
    hair: known(HAIR_STYLES, stored.hair, DEFAULT_LOOK.hair),
    hairColor: known(HAIR_COLORS, stored.hairColor, DEFAULT_LOOK.hairColor),
  }
}

export function sameLook(a: AvatarLook, b: AvatarLook): boolean {
  return a.skin === b.skin && a.hair === b.hair && a.hairColor === b.hairColor
}

export function skinToneOf(look: AvatarLook): SkinTone {
  return SKIN_TONES.find((tone) => tone.id === look.skin) ?? SKIN_TONES[1]
}

export function hairColorOf(look: AvatarLook): string {
  return (HAIR_COLORS.find((color) => color.id === look.hairColor) ?? HAIR_COLORS[1]).color
}
