import type { ReactNode } from 'react'
import { HAIR_ART } from '@/components/profile/avatar-hair'
import type { AvatarItem, AvatarSlot, EquippedItems } from '@/lib/avatar'
import {
  DEFAULT_LOOK,
  hairColorOf,
  parseAvatarLook,
  skinToneOf,
  type AvatarLook,
} from '@/lib/avatar-look'

// The avatar: the smiling hiker from onboarding, and the gear that goes on it.
//
// One drawing serves every place the avatar appears: the profile's picker,
// the dashboard hero (walking), onboarding (walking, in a starter outfit),
// the head in the bottom bar and the shop's thumbnails. All art is authored in
// one 40 x 64 coordinate space; the head and the thumbnails are crops of it,
// so they can never drift from the figure.
//
// The shirt takes the text colour (`currentColor`), so `text-primary`
// dresses it in the theme's accent. Trousers and every item keep literal
// colours, so gear stays recognisable as itself in every theme. Skin and hair
// come from the user's own choice (`look`, src/lib/avatar-look.ts).
//
// Arms and legs are their own groups, turning at the shoulder and the hip.
// Shoes and jacket sleeves are drawn inside them, so they move with the limb
// when the figure walks (`.trail-walker` in src/app/globals.css swings each
// `data-limb` group).

/** The limb nearer the viewer, and the one behind the body. */
type Side = 'back' | 'front'

interface ItemArt {
  /** Behind the body: packs. */
  behind?: ReactNode
  /** Over the shirt (jackets) or the head (hats). */
  front?: ReactNode
  /** A hat that also covers the sides and the back of the head. */
  hood?: boolean
  /** Inside each arm group: jacket sleeves. */
  sleeves?: Record<Side, ReactNode>
  /** Inside each leg group: shoes. */
  feet?: Record<Side, ReactNode>
  /**
   * Replaces `behind` and `front` when the figure faces the viewer (the
   * `greet` pose), for items that look different from the front: the cap's
   * brim points at the viewer, a pack shows its straps on the chest.
   */
  facing?: { behind?: ReactNode; front?: ReactNode }
}

/** A shoe on each foot; the far one a shade darker. */
function shoePair(
  shape: (colors: { fill: string; stroke: string }) => ReactNode,
  front: { fill: string; stroke: string },
  back: { fill: string; stroke: string }
): Record<Side, ReactNode> {
  return { front: shape(front), back: shape(back) }
}

const LACE = 'hsl(38 40% 72%)'

const STRAP = 'hsl(30 25% 28%)'

/**
 * A pack's shoulder straps over the chest, seen from the front (the side view
 * shows one strap); bigger packs add a chest strap and a hip belt.
 */
function packStraps({ chest = false, hip = false }: { chest?: boolean; hip?: boolean } = {}) {
  return (
    <g fill="none" stroke={STRAP} strokeWidth="1.5" strokeLinecap="round">
      <path d="M15.8 20.8 Q15.2 28 16 36.4" />
      <path d="M24.2 20.8 Q24.8 28 24 36.4" />
      {chest && <path d="M15.6 27.4 H24.4" strokeWidth="1" />}
      {hip && <path d="M13.4 38.4 Q20 39.6 26.6 38.4" strokeWidth="1.3" />}
    </g>
  )
}

const ITEM_ART: Record<string, ItemArt> = {
  // --- Hats ---------------------------------------------------------------
  'trail-cap': {
    front: (
      <g fill="hsl(152 32% 38%)" stroke="hsl(152 32% 24%)" strokeWidth="0.7" strokeLinejoin="round">
        <path d="M12.4 10.2 Q12.6 3 20 3.2 Q27.4 3 27.6 10.2 Z" />
        {/* The brim points the way the hiker walks. */}
        <path d="M25.6 9.2 Q30.6 8.6 33 10.4 Q29.6 11.6 25.6 10.8 Z" />
        <circle cx="20" cy="3.4" r="0.8" />
      </g>
    ),
    facing: {
      front: (
        <g fill="hsl(152 32% 38%)" stroke="hsl(152 32% 24%)" strokeWidth="0.7" strokeLinejoin="round">
          <path d="M12.4 10.2 Q12.6 3 20 3.2 Q27.4 3 27.6 10.2 Z" />
          {/* Seen from the front, the brim is a band over the forehead. */}
          <path d="M12.2 9.8 Q20 8.6 27.8 9.8 Q28 11.6 20 11.6 Q12 11.6 12.2 9.8 Z" />
          <circle cx="20" cy="3.4" r="0.8" />
        </g>
      ),
    },
  },
  'sun-hat': {
    front: (
      <g fill="hsl(38 52% 62%)" stroke="hsl(30 40% 40%)" strokeWidth="0.7" strokeLinejoin="round">
        <ellipse cx="20" cy="9.4" rx="12.4" ry="2.3" />
        <path d="M14 9.4 Q14 1.8 20 1.8 Q26 1.8 26 9.4 Z" />
        <path d="M14.2 7.6 Q20 8.6 25.8 7.6 L25.9 9 Q20 10 14.1 9 Z" fill="hsl(14 44% 46%)" stroke="none" />
      </g>
    ),
  },
  'winter-hood': {
    hood: true,
    front: (
      <g fill="hsl(212 26% 48%)" stroke="hsl(212 30% 30%)" strokeWidth="0.7" strokeLinejoin="round">
        {/* Open at the face, so the eyes and smile stay visible. */}
        <path d="M11 16.6 Q9.6 3.6 20 3.6 Q30.4 3.6 29 16.6 L26.8 16.6 Q27.8 7.2 20 7.2 Q12.2 7.2 13.2 16.6 Z" />
        <circle cx="20" cy="2.6" r="2.4" fill="hsl(40 30% 90%)" stroke="hsl(40 14% 60%)" />
      </g>
    ),
  },

  // --- Jackets ------------------------------------------------------------
  'rain-jacket': {
    front: (
      <g fill="hsl(200 45% 48%)" stroke="hsl(202 45% 30%)" strokeWidth="0.7" strokeLinejoin="round">
        <rect x="12.4" y="19.6" width="15.2" height="24.2" rx="6" />
        <path d="M14.6 20.6 Q20 25 25.4 20.6" fill="hsl(200 45% 42%)" />
        <path d="M21 23.6 V43.4" stroke="hsl(200 40% 80%)" />
      </g>
    ),
    sleeves: {
      front: (
        <rect x="16.4" y="22.2" width="6.2" height="11.6" rx="2.9" fill="hsl(200 45% 48%)" stroke="hsl(202 45% 30%)" strokeWidth="0.7" />
      ),
      back: <rect x="18.6" y="22.4" width="5.8" height="11.2" rx="2.8" fill="hsl(200 45% 36%)" />,
    },
  },
  'trail-vest': {
    front: (
      <g fill="hsl(28 48% 50%)" stroke="hsl(26 46% 32%)" strokeWidth="0.7" strokeLinejoin="round">
        <path d="M14.4 21.4 Q17 20.2 18.4 21.6 L20.6 26 L22.8 21.6 Q24.4 20.2 26.6 21.6 L26.6 42 Q20.6 44.2 14.4 42 Z" />
        <rect x="15.6" y="31" width="3.8" height="4.2" rx="0.9" fill="hsl(26 46% 40%)" />
        <rect x="21.8" y="31" width="3.8" height="4.2" rx="0.9" fill="hsl(26 46% 40%)" />
      </g>
    ),
  },
  'down-jacket': {
    front: (
      <g fill="hsl(348 30% 50%)" stroke="hsl(348 34% 32%)" strokeWidth="0.7" strokeLinejoin="round">
        <rect x="11.8" y="19.2" width="16.4" height="25" rx="6.6" />
        <g fill="none" stroke="hsl(348 30% 36%)" strokeWidth="0.6">
          <path d="M12.2 26.4 Q20 28 27.8 26.4" />
          <path d="M12.2 32.4 Q20 34 27.8 32.4" />
          <path d="M12.4 38.4 Q20 40 27.6 38.4" />
        </g>
        <path d="M14.4 20.2 Q20 23.2 25.6 20.2" fill="hsl(348 30% 44%)" />
      </g>
    ),
    sleeves: {
      front: (
        <rect x="16" y="22" width="7" height="12" rx="3.3" fill="hsl(348 30% 50%)" stroke="hsl(348 34% 32%)" strokeWidth="0.7" />
      ),
      back: <rect x="18.2" y="22.2" width="6.6" height="11.6" rx="3.2" fill="hsl(348 30% 38%)" />,
    },
  },

  // --- Backpacks ----------------------------------------------------------
  'day-pack': {
    behind: (
      <g fill="hsl(88 30% 42%)" stroke="hsl(88 34% 26%)" strokeWidth="0.7">
        <rect x="7" y="22" width="9" height="17" rx="3" />
        <rect x="8.4" y="30" width="5.6" height="5.4" rx="1.4" fill="hsl(88 30% 36%)" />
      </g>
    ),
    facing: {
      behind: (
        <rect x="11.4" y="21.6" width="17.2" height="17" rx="3.4" fill="hsl(88 30% 42%)" stroke="hsl(88 34% 26%)" strokeWidth="0.7" />
      ),
      front: packStraps(),
    },
  },
  'hiking-pack': {
    behind: (
      <g fill="hsl(28 42% 42%)" stroke="hsl(26 44% 26%)" strokeWidth="0.7" strokeLinejoin="round">
        <rect x="5.4" y="19" width="11" height="22.4" rx="3.4" />
        <rect x="6.4" y="31" width="6.6" height="7.6" rx="1.8" fill="hsl(28 42% 34%)" />
        <path d="M6 24.6 H15.8" />
      </g>
    ),
    facing: {
      behind: (
        <rect x="10.4" y="18.6" width="19.2" height="23" rx="3.6" fill="hsl(28 42% 42%)" stroke="hsl(26 44% 26%)" strokeWidth="0.7" />
      ),
      front: packStraps({ chest: true }),
    },
  },
  'expedition-pack': {
    behind: (
      <g fill="hsl(198 32% 40%)" stroke="hsl(200 36% 24%)" strokeWidth="0.7" strokeLinejoin="round">
        <rect x="3.8" y="15.6" width="12.8" height="27" rx="4" />
        <ellipse cx="10.2" cy="15.4" rx="6.4" ry="2.6" fill="hsl(36 40% 52%)" stroke="hsl(30 40% 32%)" />
        <rect x="4.8" y="31.4" width="7.6" height="8.6" rx="2" fill="hsl(198 32% 32%)" />
        <path d="M4.4 23.6 H16" />
      </g>
    ),
    facing: {
      behind: (
        <g strokeWidth="0.7" strokeLinejoin="round">
          <rect x="9.4" y="15.6" width="21.2" height="27" rx="4" fill="hsl(198 32% 40%)" stroke="hsl(200 36% 24%)" />
          {/* The bedroll on top shows either side of the head. */}
          <ellipse cx="20" cy="15.4" rx="10.4" ry="2.6" fill="hsl(36 40% 52%)" stroke="hsl(30 40% 32%)" />
        </g>
      ),
      front: packStraps({ chest: true, hip: true }),
    },
  },

  // --- Shoes --------------------------------------------------------------
  'trail-shoes': {
    feet: shoePair(
      (c) => (
        <g fill={c.fill} stroke={c.stroke} strokeWidth="0.7" strokeLinejoin="round">
          <rect x="16.4" y="56.8" width="9" height="4.4" rx="1.8" />
          <path d="M16.6 59.6 H25.2" stroke="hsl(38 40% 80%)" strokeWidth="0.6" />
        </g>
      ),
      { fill: 'hsl(30 20% 45%)', stroke: 'hsl(30 22% 28%)' },
      { fill: 'hsl(30 20% 40%)', stroke: 'hsl(30 22% 24%)' }
    ),
  },
  'hiking-boots': {
    feet: shoePair(
      (c) => (
        <g fill={c.fill} stroke={c.stroke} strokeWidth="0.7" strokeLinejoin="round">
          <rect x="16.4" y="53" width="8.8" height="8.2" rx="2" />
          <path d="M17.6 55.6 H22.6" stroke={LACE} strokeWidth="0.6" />
        </g>
      ),
      { fill: 'hsl(24 40% 34%)', stroke: 'hsl(24 44% 20%)' },
      { fill: 'hsl(24 40% 30%)', stroke: 'hsl(24 44% 18%)' }
    ),
  },
  'expedition-boots': {
    feet: shoePair(
      (c) => (
        <g fill={c.fill} stroke={c.stroke} strokeWidth="0.7" strokeLinejoin="round">
          <rect x="16" y="49.6" width="9.4" height="11.6" rx="2.2" />
          <path d="M16.2 59.4 H25.2" strokeWidth="1.2" />
          <path d="M17.4 52.6 H22.4 M17.4 55.2 H22.4" stroke={LACE} strokeWidth="0.6" />
        </g>
      ),
      { fill: 'hsl(215 18% 35%)', stroke: 'hsl(215 22% 20%)' },
      { fill: 'hsl(215 18% 31%)', stroke: 'hsl(215 22% 18%)' }
    ),
  },
}

/**
 * How the figure holds itself.
 * - `stride`: standing still, legs and arms a little apart, as mid-stride.
 * - `working`: at a desk, both arms reaching forward to a keyboard and the
 *   legs straight (the desk hides them); the eyes look down at the screen.
 * - `wave`: standing, the near arm raised beside the head to say hello.
 * - `jog`: leaning forward in a long stride. With `walking` the limbs swing
 *   faster and wider (`.trail-jogger`) and the lean stays.
 * - `rest`: seated (the body drops so a bench seat meets the hips), legs
 *   angled forward to the ground, a steaming cup in the near hand.
 * - `greet`: turned to face the viewer, standing, both arms raised to say
 *   hello, in all the gear worn (`FrontHiker`).
 * - `hello`: the same with one arm raised, for a quieter moment (the evening
 *   recap). Every other pose shows the hiker from the side.
 *
 * Every pose but `jog` gives way to the swing while walking.
 */
export type AvatarPose = 'stride' | 'working' | 'wave' | 'jog' | 'rest' | 'greet' | 'hello'

/** The side-view poses; `greet` and `hello` are drawn by FrontHiker instead. */
type SidePose = Exclude<AvatarPose, 'greet' | 'hello'>

interface PoseTransforms {
  backLeg: string
  backArm: string
  frontLeg: string
  frontArm: string
  /** Moves the whole figure: the jog's lean, the drop onto a seat. */
  body?: string
}

const POSES: Record<SidePose, PoseTransforms> = {
  stride: {
    backLeg: 'rotate(16 20 40)',
    backArm: 'rotate(-18 21.5 23)',
    frontLeg: 'rotate(-16 20 40)',
    frontArm: 'rotate(18 19.5 23)',
  },
  working: {
    backLeg: 'rotate(0 20 40)',
    backArm: 'rotate(-32 21.5 23)',
    frontLeg: 'rotate(0 20 40)',
    frontArm: 'rotate(-40 19.5 23)',
  },
  wave: {
    backLeg: 'rotate(6 20 40)',
    backArm: 'rotate(-8 21.5 23)',
    frontLeg: 'rotate(-6 20 40)',
    frontArm: 'rotate(-125 19.5 23)',
  },
  jog: {
    backLeg: 'rotate(32 20 40)',
    backArm: 'rotate(-48 21.5 23)',
    frontLeg: 'rotate(-36 20 40)',
    frontArm: 'rotate(40 19.5 23)',
    body: 'rotate(9 20 60)',
  },
  rest: {
    backLeg: 'rotate(-44 20 40)',
    backArm: 'rotate(-12 21.5 23)',
    frontLeg: 'rotate(-52 20 40)',
    frontArm: 'rotate(-68 19.5 23)',
    body: 'translate(0 8)',
  },
}

/** The pose actually held: walking swings the limbs instead, except a jog. */
function heldPose(pose: AvatarPose, walking: boolean): AvatarPose | null {
  return walking && pose !== 'jog' ? null : pose
}

/**
 * The cup in the resting hand, upright where the hand ends (the arm turns
 * -68 degrees at the shoulder), with steam that rises (`.avatar-steam`).
 */
const CUP = (
  <g data-avatar-cup="">
    <g className="avatar-steam" fill="none" stroke="#b9ae9c" strokeWidth="0.5" strokeLinecap="round">
      <path d="M32.6 23.6 Q32 21.8 33 20.4" />
      <path d="M34.6 23.6 Q34 21.8 35 20.4" />
    </g>
    <rect x="31.2" y="24.6" width="4.6" height="5.4" rx="1" fill="#efe9dd" stroke="#b9ae9c" strokeWidth="0.5" />
    <path d="M35.8 25.8 Q37.6 27 35.8 28.6" fill="none" stroke="#b9ae9c" strokeWidth="0.6" />
  </g>
)

function artOf(id: string | null | undefined): ItemArt | undefined {
  return id ? ITEM_ART[id] : undefined
}

/** One worn item's piece, marked with its id. */
function Worn({ id, children }: { id: string | null; children: ReactNode }) {
  if (!id || !children) return null
  return <g data-avatar-item={id}>{children}</g>
}

/** The face; `focused` lowers the eyes and keeps the smile small. */
function Face({ look, focused = false }: { look: AvatarLook; focused?: boolean }) {
  const eyeY = focused ? 13.4 : 12.6
  const { color, cheek, ink } = skinToneOf(look)
  return (
    <>
      <circle cx="20" cy="12" r="7.5" fill={color} />
      <circle cx="15.8" cy="14.8" r="1.2" fill={cheek} opacity="0.45" />
      <circle cx="24.2" cy="14.8" r="1.2" fill={cheek} opacity="0.45" />
      <circle cx="17.6" cy={eyeY} r="0.85" fill={ink} />
      <circle cx="22.4" cy={eyeY} r="0.85" fill={ink} />
      <path
        d={focused ? 'M18.8 16 Q20 16.5 21.2 16' : 'M18.3 15.4 Q20 16.5 21.7 15.4'}
        fill="none"
        stroke={ink}
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </>
  )
}

/** A part of the hairstyle, in the chosen colour. */
function Hair({ look, children }: { look: AvatarLook; children: ReactNode }) {
  if (!children) return null
  return (
    <g data-avatar-hair={look.hair} fill={hairColorOf(look)}>
      {children}
    </g>
  )
}

/** The head with its hair, or with the hat that is worn and the hair below it. */
function HeadWithHat({
  hat,
  look,
  focused = false,
  facing = false,
}: {
  hat: string | null
  look: AvatarLook
  focused?: boolean
  /** Use the hat's front-view art where it has one. */
  facing?: boolean
}) {
  const hatArt = artOf(hat)
  const art = (facing && hatArt?.facing?.front) || hatArt?.front
  const hair = HAIR_ART[look.hair]
  if (!art) {
    return (
      <>
        <Hair look={look}>{hair.behind}</Hair>
        <Face look={look} focused={focused} />
        <Hair look={look}>{hair.front}</Hair>
      </>
    )
  }
  return (
    <>
      <Hair look={look}>{hatArt?.hood ? hair.underHood : hair.underHat}</Hair>
      <Face look={look} focused={focused} />
      <Worn id={hat}>{art}</Worn>
    </>
  )
}

interface HikerProps {
  equipped: EquippedItems
  /** Swing the limbs (`.trail-walker`) instead of holding `pose`. */
  walking: boolean
  pose?: AvatarPose
  /** Draw the body faint and only the gear at full strength (thumbnails). */
  faintBody?: boolean
}

/** The whole figure, as SVG children of a 0 0 40 64 viewBox. */
function Hiker({ equipped, walking, pose = 'stride', faintBody = false }: HikerProps) {
  const jacket = artOf(equipped.jacket)
  const pack = artOf(equipped.backpack)
  const shoes = artOf(equipped.boots)
  const look = parseAvatarLook(equipped.look)
  const body = faintBody ? 0.25 : undefined
  const side = heldPose(pose, walking)
  const held = side === 'greet' || side === 'hello' ? 'stride' : side
  const POSE = POSES[held ?? 'stride']
  const working = held === 'working'
  const waving = held === 'wave'
  const limb = (transform: string, which: 'a' | 'b') =>
    walking ? { 'data-limb': which } : { transform }
  // At work the arms tap at the keyboard (`.hero-typing` in globals.css);
  // the extra layer turns on top of the pose's own rotation.
  const typing = (which: 'a' | 'b', children: ReactNode) =>
    working ? <g data-typing={which}>{children}</g> : children
  // The raised hand waves a few times (`.avatar-waving`), the same way.
  const frontArm = (children: ReactNode) =>
    waving ? <g data-waving="">{children}</g> : typing('b', children)

  return (
    <g transform={held ? POSES[held].body : undefined}>
      <g {...limb(POSE.backLeg, 'b')}>
        <g opacity={body}>
          <rect x="17" y="40" width="6" height="20" rx="3" fill="#2F3A35" />
          {!shoes?.feet && <rect x="17" y="58" width="7.5" height="3" rx="1.5" fill="#232B27" />}
        </g>
        <Worn id={equipped.boots}>{shoes?.feet?.back}</Worn>
      </g>

      <g {...limb(POSE.backArm, 'a')}>
        {typing(
          'a',
          <>
            <rect x="19" y="23" width="5" height="15" rx="2.5" fill="#3B5550" opacity={body} />
            <Worn id={equipped.jacket}>{jacket?.sleeves?.back}</Worn>
          </>
        )}
      </g>

      <Worn id={equipped.backpack}>{pack?.behind}</Worn>

      <rect x="13" y="20" width="14" height="23" rx="6" fill="currentColor" opacity={body} />
      <Worn id={equipped.jacket}>{jacket?.front}</Worn>
      {pack?.behind && (
        <path
          d="M15.6 21.2 Q16.6 28 16 36.6"
          fill="none"
          stroke="hsl(30 25% 28%)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}

      <g {...limb(POSE.frontLeg, 'a')}>
        <g opacity={body}>
          <rect x="17" y="40" width="6" height="20" rx="3" fill="#3D4A44" />
          {!shoes?.feet && <rect x="17" y="58" width="7.5" height="3" rx="1.5" fill="#232B27" />}
        </g>
        <Worn id={equipped.boots}>{shoes?.feet?.front}</Worn>
      </g>

      <g {...limb(POSE.frontArm, 'b')}>
        {frontArm(
          <>
            <g opacity={body}>
              <rect x="17" y="23" width="5" height="15" rx="2.5" fill={skinToneOf(look).color} />
              <rect x="16.6" y="22.4" width="5.8" height="5.6" rx="2.6" fill="currentColor" />
            </g>
            <Worn id={equipped.jacket}>{jacket?.sleeves?.front}</Worn>
          </>
        )}
      </g>
      {held === 'rest' && CUP}

      {faintBody ? (
        <>
          <g opacity={body}>
            <Face look={DEFAULT_LOOK} />
          </g>
          <Worn id={equipped.hat}>{artOf(equipped.hat)?.front}</Worn>
        </>
      ) : (
        <HeadWithHat hat={equipped.hat} look={look} focused={working} />
      )}
    </g>
  )
}

/**
 * Side-view pieces (an arm, a leg, a shoe) moved to their place on the
 * front-facing body. The side view draws an arm around x = 19.5, a leg
 * around x = 20 and a shoe around x = 20.9.
 */
const FRONT = {
  /** Each arm turns up at the side-view shoulder, then moves out to its own. */
  leftArm: 'translate(-6 0) rotate(145 19.5 23)',
  rightArm: 'translate(7 0) rotate(-145 19.5 23)',
  /** `hello`: the left arm hangs, a little away from the body. */
  leftArmDown: 'translate(-6 0) rotate(12 19.5 23)',
  leftLeg: 'translate(-3.2 0)',
  rightLeg: 'translate(3.2 0)',
  /**
   * A shoe with its toe at the viewer: narrowed to about the leg's width and
   * set under that leg. The left one is mirrored, so the pair is symmetric.
   */
  leftFoot: 'translate(16.8 0) scale(-0.78 1) translate(-20.9 0)',
  rightFoot: 'translate(23.2 0) scale(0.78 1) translate(-20.9 0)',
}

/**
 * The hiker turned to face the viewer, both arms up to say hello (the
 * `greet` pose) or only one, the other at its side (`hello`, the calm one). Built from the side view's own pieces (the arms with their
 * sleeves, the legs, the shoes, the jacket, the head) so the gear is drawn
 * once and looks the same in both views; only items that read differently
 * from the front (the cap, the packs) bring `facing` art.
 *
 * Each raised hand waves (`.avatar-waving`), outward on its own side.
 */
function FrontHiker({ equipped, bothArms }: { equipped: EquippedItems; bothArms: boolean }) {
  const look = parseAvatarLook(equipped.look)
  const jacket = artOf(equipped.jacket)
  const pack = artOf(equipped.backpack)
  const shoes = artOf(equipped.boots)

  const leg = (transform: string) => (
    <g transform={transform}>
      <rect x="17" y="40" width="6" height="20" rx="3" fill="#3D4A44" />
    </g>
  )
  const shoe = (transform: string) => (
    <g transform={transform}>
      {shoes?.feet ? (
        <Worn id={equipped.boots}>{shoes.feet.front}</Worn>
      ) : (
        <rect x="17" y="58" width="7.5" height="3" rx="1.5" fill="#232B27" />
      )}
    </g>
  )
  const arm = (transform: string, side?: 'left' | 'right') => (
    <g transform={transform}>
      <g data-waving={side}>
        <rect x="17" y="23" width="5" height="15" rx="2.5" fill={skinToneOf(look).color} />
        <rect x="16.6" y="22.4" width="5.8" height="5.6" rx="2.6" fill="currentColor" />
        <Worn id={equipped.jacket}>{jacket?.sleeves?.front}</Worn>
      </g>
    </g>
  )

  return (
    <g data-avatar-facing="">
      <Worn id={equipped.backpack}>{pack?.facing?.behind ?? pack?.behind}</Worn>

      {leg(FRONT.leftLeg)}
      {leg(FRONT.rightLeg)}
      {shoe(FRONT.leftFoot)}
      {shoe(FRONT.rightFoot)}

      <rect x="13" y="20" width="14" height="23" rx="6" fill="currentColor" />
      <Worn id={equipped.jacket}>{jacket?.front}</Worn>
      <Worn id={equipped.backpack}>{pack?.facing?.front}</Worn>

      {arm(bothArms ? FRONT.leftArm : FRONT.leftArmDown, bothArms ? 'left' : undefined)}
      {arm(FRONT.rightArm, 'right')}

      <HeadWithHat hat={equipped.hat} look={look} facing />
    </g>
  )
}

interface AvatarFigureProps {
  equippedItems: EquippedItems
  className?: string
  /**
   * Walk on the spot: arms and legs swing and the body bobs
   * (`.trail-walker`). Standing still otherwise, mid-stride.
   */
  walking?: boolean
  /** How it holds itself; while walking only `jog` still counts. */
  pose?: AvatarPose
  /** Hide it from assistive technology where the scene around it is. */
  decorative?: boolean
}

export function AvatarFigure({
  equippedItems,
  className,
  walking = false,
  pose = 'stride',
  decorative = false,
}: AvatarFigureProps) {
  return (
    <svg
      viewBox="0 0 40 64"
      className={[
        'block overflow-visible',
        walking && 'trail-walker',
        walking && pose === 'jog' && 'trail-jogger',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid="avatar-figure"
      data-slot={walking ? 'trail-walker' : undefined}
      data-pose={heldPose(pose, walking) ?? undefined}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'Your avatar' })}
    >
      {!walking && (pose === 'greet' || pose === 'hello') ? (
        <FrontHiker equipped={equippedItems} bothArms={pose === 'greet'} />
      ) : (
        <Hiker equipped={equippedItems} walking={walking} pose={pose} />
      )}
    </svg>
  )
}

/** Head and hat, centred in a square for a round frame. */
const HEAD_BOX = '6.5 -3.5 27 27'

interface AvatarHeadProps {
  equippedItems: EquippedItems
  className?: string
}

/**
 * Just the avatar's head with the hat that is worn, or its hair. Drawn
 * without a body rather than cropped out of the figure, so no shoulder shows
 * under it.
 */
export function AvatarHead({ equippedItems, className }: AvatarHeadProps) {
  return (
    <svg
      viewBox={HEAD_BOX}
      className={className}
      role="img"
      aria-label="Your avatar"
      data-testid="avatar-head"
    >
      <HeadWithHat hat={equippedItems.hat} look={parseAvatarLook(equippedItems.look)} />
    </svg>
  )
}

/** Each slot's region of the figure, square, for the shop's thumbnails. */
const PREVIEW_BOXES: Record<AvatarSlot, string> = {
  hat: '6 -3 28 28',
  jacket: '6 17 28 28',
  backpack: '1 14 28 28',
  boots: '7 40 26 26',
}

const NOTHING_WORN: EquippedItems = { hat: null, jacket: null, backpack: null, boots: null }

/**
 * One item on its own, zoomed to its slot's region of the figure, worn by a
 * faint hiker: isolated gear is hard to read at thumbnail size (a jacket alone
 * is an anonymous block), and the body gives it its context.
 *
 * Falls back to the catalog emoji for an item that has no art yet, so adding
 * a catalog entry can never render an empty thumbnail.
 */
export function AvatarItemArt({ item, className }: { item: AvatarItem; className?: string }) {
  if (!ITEM_ART[item.id]) {
    return (
      <span className={className} aria-hidden="true">
        {item.emoji}
      </span>
    )
  }

  return (
    <svg
      viewBox={PREVIEW_BOXES[item.slot]}
      className={className}
      aria-hidden="true"
      data-avatar-item-preview={item.id}
    >
      <Hiker equipped={{ ...NOTHING_WORN, [item.slot]: item.id }} walking={false} faintBody />
    </svg>
  )
}

/** What the hiker wears in onboarding, before anything is bought. */
export const STARTER_OUTFIT: EquippedItems = {
  hat: 'trail-cap',
  jacket: null,
  backpack: 'day-pack',
  boots: null,
}
