import type { ReactNode } from 'react'
import type { PromptCategoryId } from '@/lib/prompts/categories'
import { cn } from '@/lib/utils'

/**
 * The landscape of each prompt topic, in the style of the dashboard's
 * (`DashboardHeroScene`). Drawn on 320 x 200 units with the ground at the
 * bottom. A narrow tile crops both sides and a wide one the top, so what a
 * scene is about stays within x 70-250 and below y 60.
 */

const LEAF = '#5f9a54'
const LEAF_LIGHT = '#7fae6a'
const STEM = '#4f7f48'
const PATH = '#efe2c0'
const RED = '#b5573d'
const TEAL = '#3f6b70'
const INK = '#4c4538'
const BROWN = '#4a3426'

function Tree({ x, y, scale = 1, color = LEAF }: { x: number; y: number; scale?: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-3" y="-26" width="6" height="28" fill="#7a6a4c" />
      <circle cy="-40" r="20" fill={color} />
      <circle cx="-11" cy="-32" r="12" fill={color} />
      <circle cx="12" cy="-31" r="11" fill={color} />
    </g>
  )
}

function Fir({ x, y, scale = 1, color = '#3f6f55' }: { x: number; y: number; scale?: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-2" y="-6" width="4" height="8" fill="#6b5a40" />
      <path d="M0 -46 L13 -22 H7 L16 -5 H-16 L-7 -22 H-13Z" fill={color} />
    </g>
  )
}

function Tent({ x, y, scale, color, inside }: { x: number; y: number; scale: number; color: string; inside: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-30 0 L0 -36 L30 0Z" fill={color} />
      <path d="M-9 0 L0 -36 L9 0Z" fill={inside} />
    </g>
  )
}

function Flower({ x, y, height, color }: { x: number; y: number; height: number; color: string }) {
  return (
    <g>
      <path d={`M${x} ${y}q3 ${-height / 2} 0 ${-height}`} fill="none" stroke={STEM} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx={x} cy={y - height} r="5.5" fill={color} />
      <circle cx={x} cy={y - height} r="2" fill="#fbf3dc" />
    </g>
  )
}

function Sunflower({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {Array.from({ length: 14 }, (_, i) => (
        <ellipse
          key={i}
          cy="-24"
          rx="6.5"
          ry="13"
          fill={i % 2 ? '#eeb84a' : '#f2c96a'}
          transform={`rotate(${Math.round((i * 3600) / 14) / 10})`}
        />
      ))}
      <circle r="16" fill="#6b4527" />
      <circle r="9" fill="#7d5531" />
    </g>
  )
}

const MEADOW = [
  { x: 40, y: 192, height: 36, color: '#c79be0' },
  { x: 78, y: 186, height: 40, color: '#e58a8a' },
  { x: 96, y: 192, height: 30, color: '#f2c96a' },
  { x: 118, y: 188, height: 52, color: '#c79be0' },
  { x: 140, y: 194, height: 34, color: '#e58a8a' },
  { x: 164, y: 190, height: 46, color: '#f2c96a' },
  { x: 190, y: 194, height: 30, color: '#c79be0' },
  { x: 212, y: 188, height: 50, color: '#e58a8a' },
  { x: 238, y: 194, height: 36, color: '#f2c96a' },
  { x: 278, y: 190, height: 42, color: '#e58a8a' },
]

const SUNFLOWERS = [
  { x: 52, y: 176, scale: 0.4 },
  { x: 88, y: 172, scale: 0.42 },
  { x: 116, y: 178, scale: 0.36 },
  { x: 222, y: 174, scale: 0.4 },
  { x: 250, y: 178, scale: 0.36 },
  { x: 284, y: 172, scale: 0.44 },
]

const STARS = [
  [100, 70], [130, 96], [146, 64], [196, 86], [222, 66], [250, 96], [286, 56],
  [40, 80], [208, 112], [92, 112], [66, 98],
]

interface Scene {
  sky: string
  /** The sky is dark, so words on it are light. */
  night?: boolean
  art: ReactNode
}

const SCENES: Record<PromptCategoryId, Scene> = {
  // A boat on calm water.
  stress: {
    sky: '#dbe7e4',
    art: (
      <>
        <circle cx="236" cy="86" r="17" fill="#f4dc9c" />
        <path d="M0 122Q70 96 150 116T320 104V200H0Z" fill="#a9c3bd" />
        <path d="M0 130H320V200H0Z" fill="#7fa9ac" />
        <g transform="translate(224 141)">
          <path d="M-24 0H24L15 11H-15Z" fill="#8a5a3c" />
          <path d="M0 -4V-46L24 -8Z" fill="#fbf5e4" />
          <path d="M-4 -4V-36L-18 -8Z" fill="#ecd9b4" />
        </g>
        <path d="M0 152Q40 143 80 152T160 152T240 152T320 152V200H0Z" fill="#5d8f98" />
        <path d="M0 172Q40 162 80 172T160 172T240 172T320 172V200H0Z" fill="#44747f" />
        <path d="M40 140h26M120 143h18M272 139h20" fill="none" stroke="#c4dad7" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  // A meadow in flower.
  mindfulness: {
    sky: '#e9efd9',
    art: (
      <>
        <circle cx="196" cy="106" r="24" fill="#f2c96a" />
        <path d="M0 130Q90 104 180 128T320 116V200H0Z" fill="#b9cf98" />
        <path d="M0 154Q100 134 200 152T320 146V200H0Z" fill="#8fb873" />
        {MEADOW.map((flower) => (
          <Flower key={flower.x} {...flower} />
        ))}
        <path d="M0 188Q80 180 160 187T320 184V200H0Z" fill="#6d9f5a" />
      </>
    ),
  },
  // Two tents around one fire.
  relationships: {
    sky: '#efdcc4',
    art: (
      <>
        <path d="M0 124Q80 92 170 118T320 100V200H0Z" fill="#c9ab8c" />
        <Fir x={80} y={150} color="#6d7f5c" />
        <Fir x={250} y={148} scale={1.15} color="#6d7f5c" />
        <path d="M0 146Q160 132 320 146V200H0Z" fill="#8f9a68" />
        <Tent x={112} y={172} scale={0.95} color={RED} inside="#7f3827" />
        <Tent x={208} y={172} scale={0.95} color={TEAL} inside="#294a4e" />
        <g transform="translate(160 178)">
          <circle cy="-13" r="20" fill="#f6cf7a" opacity="0.4" />
          <path d="M0 -26Q12 -12 7 0H-7Q-12 -10 0 -26Z" fill="#e0752f" />
          <path d="M0 -14Q6 -6 3 0H-3Q-6 -6 0 -14Z" fill="#f8d77e" />
          <path d="M-12 3L12 -1M-12 -1L12 3" stroke="#6b4a30" strokeWidth="4" strokeLinecap="round" />
        </g>
      </>
    ),
  },
  // The sun coming up over a well-trodden path.
  routine: {
    sky: '#f1e6cb',
    art: (
      <>
        <circle cx="160" cy="106" r="30" fill="#eeb95a" />
        <path d="M0 118Q80 96 160 112T320 100V200H0Z" fill="#c2cc97" />
        <path d="M0 142Q90 118 190 138T320 128V200H0Z" fill="#9dbd80" />
        <path d="M150 200C190 178 236 172 208 156S128 146 160 126L166 126C146 142 214 142 232 156S232 186 206 200Z" fill="#eddfba" />
        <Tree x={100} y={158} scale={0.7} />
        <Tree x={252} y={146} scale={0.5} color={LEAF_LIGHT} />
        <Tree x={118} y={164} scale={0.45} color={LEAF_LIGHT} />
      </>
    ),
  },
  // One sunflower standing tall.
  confidence: {
    sky: '#dfebe6',
    art: (
      <>
        <path d="M0 138Q90 116 180 134T320 124V200H0Z" fill="#b9cf98" />
        <path d="M0 162Q100 148 200 160T320 154V200H0Z" fill="#8fb873" />
        {SUNFLOWERS.map(({ x, y, scale }) => (
          <g key={x}>
            <path d={`M${x} ${y + 14}V${y}`} stroke={STEM} strokeWidth="3" strokeLinecap="round" />
            <Sunflower x={x} y={y - 6} scale={scale} />
          </g>
        ))}
        <path d="M162 200Q168 160 162 126" fill="none" stroke={STEM} strokeWidth="6" strokeLinecap="round" />
        <path d="M164 170Q190 150 202 164Q186 178 164 174ZM162 182Q138 164 126 176Q140 190 162 186Z" fill={LEAF} />
        <Sunflower x={163} y={126} scale={0.86} />
      </>
    ),
  },
  // A path that leads to one tree and nowhere else.
  focus: {
    sky: '#e6eadb',
    art: (
      <>
        <path d="M0 134Q100 118 190 130T320 116V200H0Z" fill="#c5cfa6" />
        <path d="M0 178Q120 158 232 146T320 152V200H0Z" fill="#94b777" />
        <path d="M62 200Q150 178 226 148L232 148Q190 180 128 200Z" fill={PATH} />
        <Tree x={236} y={152} scale={1.35} />
        <path d="M276 98q5 -5 10 0q5 -5 10 0" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
  },
  // Someone running up a hill.
  fitness: {
    sky: '#e3ebe6',
    art: (
      <>
        <path d="M0 150Q60 110 120 130T320 90V200H0Z" fill="#b9c9b4" />
        <path d="M0 200Q90 176 140 126Q166 100 194 112Q250 140 320 200Z" fill="#86a878" />
        <path
          d="M96 200C150 194 222 192 220 180S118 176 128 163S206 160 200 149S150 142 156 132S174 122 168 110"
          fill="none"
          stroke="#f0e4c4"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <Fir x={84} y={192} scale={0.8} />
        <Fir x={244} y={182} scale={0.8} />
        <Fir x={104} y={180} scale={0.55} color="#5c8a6a" />
        <g transform="translate(166 160) scale(.95)" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="3" cy="-33" r="5" fill={BROWN} />
          <path d="M1 -26L-2 -13" stroke={RED} strokeWidth="7" />
          <path d="M-2 -12L6 -6L3 2M-2 -12L-8 -5L-15 -6" stroke="#3a4050" strokeWidth="3.6" />
          <path d="M1 -24L9 -18L14 -23M0 -24L-8 -19L-6 -13" stroke={BROWN} strokeWidth="2.8" />
        </g>
      </>
    ),
  },
  // A summit with a flag on it.
  ambition: {
    sky: '#dce7ea',
    art: (
      <g transform="translate(0 16)">
        <path d="M0 170L70 110L120 150L250 96L320 150V200H0Z" fill="#b3c4c4" />
        <path d="M50 200L164 72L276 200Z" fill="#6f8a86" />
        <path d="M164 72L276 200H176L186 150L160 120Z" fill="#5a7673" />
        <path d="M164 72L194 106L180 102L172 114L160 100L146 110L134 106Z" fill="#fbf7ea" />
        <path d="M164 74V48" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M165 48L186 55L165 62Z" fill={RED} />
        <path d="M0 178Q90 162 180 178T320 172V200H0Z" fill="#7fa56a" />
        <Fir x={82} y={186} scale={0.8} />
        <Fir x={104} y={192} scale={0.6} />
        <Fir x={236} y={188} scale={0.75} />
      </g>
    ),
  },
  // A signpost where the path forks.
  discovery: {
    sky: '#ece7d3',
    art: (
      <>
        <path d="M0 126Q100 104 200 124T320 112V200H0Z" fill="#c9cf9f" />
        <path d="M0 146Q160 130 320 146V200H0Z" fill="#9dbd80" />
        <path d="M138 200Q152 172 96 140L104 139Q160 160 164 172Q176 156 226 139L234 140Q172 176 186 200Z" fill={PATH} />
        <path d="M161 170V104" stroke="#7a5a3a" strokeWidth="5" strokeLinecap="round" />
        <path d="M160 108H118L108 116L118 124H160Z" fill={RED} />
        <path d="M162 126H200L210 134L200 142H162Z" fill={TEAL} />
        <Tree x={70} y={158} scale={0.55} color={LEAF_LIGHT} />
        <Fir x={256} y={162} scale={0.8} />
      </>
    ),
  },
  // A telescope under the stars.
  future: {
    sky: '#27404a',
    night: true,
    art: (
      <>
        {STARS.map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r={i % 3 ? 1.4 : 2.3} fill="#f6e9bf" />
        ))}
        <path d="M228 74a16 16 0 1 0 14 24a13 13 0 1 1 -14 -24Z" fill="#f2dc9c" />
        <path d="M0 146Q90 112 190 138T320 122V200H0Z" fill="#36584f" />
        <path d="M0 176Q120 146 220 164T320 168V200H0Z" fill="#254438" />
        <Tent x={112} y={170} scale={0.7} color="#d99a4e" inside="#f8dc93" />
        <path d="M184 166L192 140L200 166M192 140V160" fill="none" stroke="#d8c9a4" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <g transform="translate(192 138) rotate(-34)">
          <rect x="-16" y="-5" width="34" height="10" rx="2" fill="#f0e4c4" />
          <rect x="18" y="-7" width="8" height="14" rx="2" fill={RED} />
        </g>
      </>
    ),
  },
}

/** The text colour that reads on a topic's sky, whatever the app's theme. */
export function sceneInk(topic: PromptCategoryId): string {
  return SCENES[topic].night ? 'text-[#f3ecd9]' : 'text-[#22392e]'
}

interface TopicSceneProps {
  topic: PromptCategoryId
  /**
   * `fill` crops the scene to cover its box. `ground` keeps its full width at
   * the bottom of a tall box and leaves the rest to the sky.
   */
  fit?: 'fill' | 'ground'
  className?: string
}

/**
 * Fills its nearest positioned ancestor, behind what else is in there.
 * Decorative: the topic is always named next to it. Dimmed in the dark theme.
 */
export function TopicScene({ topic, fit = 'fill', className }: TopicSceneProps) {
  const { sky, art } = SCENES[topic]
  return (
    <span
      aria-hidden="true"
      className={cn('absolute inset-0 -z-10 block overflow-hidden dark:brightness-[.82]', className)}
      style={{ backgroundColor: sky }}
    >
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMidYMax slice"
        className={cn('absolute bottom-0 left-0 w-full', fit === 'fill' ? 'h-full' : 'h-auto')}
      >
        {art}
      </svg>
    </span>
  )
}
