"use client";

import { useEffect, useId, useState } from "react";
import { Check, Clock, Compass, RefreshCw, Target, Unlock } from "lucide-react";
import { INSIGHT_TYPES } from "@/lib/insights";
import { metTarget } from "@/lib/metrics";
import {
  REFLECTION_PROMPTS,
  randomReflectionPrompt,
  type ReflectionPrompt,
} from "@/lib/daily-reflection";
import { calculateHabitCheckInXp } from "@/lib/habit-xp";
import { eveningFields, EVENING_XP } from "./evening-review";
import { useCountUp } from "./useCountUp";

// The product shots, drawn rather than photographed, and clickable where the
// app itself is clickable.
//
// A screenshot of this app would be a screenshot of one theme, would go stale
// the first time a surface changes, and would have to be re-cut for phone
// width. These panels are the same surfaces rebuilt from the numbers the app
// really pays out, so a visitor who ticks a habit here sees the reward they
// would get for ticking it after signing up.
//
// Colours are literal on purpose: this page sits outside (app) and must not
// follow the in-app theme.

const CARD =
  "rounded-[1.25rem] border border-[color:var(--shot-edge,#eae5da)] bg-white p-5 shadow-[0_1px_2px_rgba(27,26,23,0.04)]";
const ROW = "flex items-center gap-3 rounded-xl border border-[color:var(--shot-soft,#f3efe6)] px-3.5 py-3";
const PILL = "shrink-0 rounded-full bg-[color:var(--shot-tint,#fdf4e2)] px-2.5 py-1 text-[0.76rem] font-bold text-[color:var(--shot-accent,#9a6200)]";
const PILL_GREEN =
  "shrink-0 rounded-full bg-[color:var(--shot-leaf,#eaf3ed)] px-2.5 py-1 text-[0.76rem] font-bold text-[color:var(--shot-green,#3f7d5b)]";

// ── The numbers, taken from the app rather than invented ─────────────────
//
// Level bands come from xpForLevel(level) = 25·level² + 25·level, so level 6
// runs from 1,050 to 1,400 XP. A habit pays round(10 × min(2, 1 + streak×0.02))
// XP and a flat 3 coins (src/lib/habit-xp.ts); a completed task pays 5 XP
// (src/lib/tasks.ts). Change one of those and this panel has to change too.
//
// The readout counts down what is left rather than up towards a total,
// because that is what both dashboard heroes show -- `Math.max(0, xpNext -
// totalXp) XP to Level n` -- and someone who signs up should not meet a
// second way of saying it.
const LEVEL = 6;
const LEVEL_FLOOR = 1050;
const LEVEL_CEILING = 1400;
const BASE_XP = 1240;
const BASE_COINS = 86;

// The seeded Daily Reflection template's own reward, and its own field
// placeholder -- see the migration that creates them,
// 20260911120000_create_daily_reflection_template.sql.
const REFLECTION_XP = 10;
const REFLECTION_QUESTION = "What gave you energy today, and what quietly drained it?";

interface Checkable {
  id: string
  emoji: string
  label: string
  sub: string
  xp: number
  coins: number
}

const CHECKABLE: Checkable[] = [
  {
    id: "move",
    emoji: "🏃",
    label: "Move for 20 minutes",
    sub: "Habit · 12-day streak",
    xp: 12,
    coins: 3,
  },
  {
    id: "update",
    emoji: "📋",
    label: "Send the project update",
    sub: "Task · due today",
    xp: 5,
    coins: 0,
  },
];

function Tick({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-200 ${
        done ? "bg-[#3f7d5b] text-white" : "border-[1.5px] border-[#eae5da]"
      }`}
    >
      {done && <Check className="size-3.5" strokeWidth={3} />}
    </span>
  );
}

function Row({
  emoji,
  label,
  sub,
  trailing,
}: {
  emoji?: string
  label: string
  sub?: string
  trailing?: React.ReactNode
}) {
  return (
    <div className={ROW}>
      {emoji && <span aria-hidden="true" className="shrink-0 text-lg">{emoji}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[0.95rem] font-semibold text-[color:var(--shot-ink,#1b1a17)]">{label}</span>
        {sub && <span className="block text-[0.8rem] font-medium text-[color:var(--shot-muted,#6f6b63)]">{sub}</span>}
      </span>
      {trailing}
    </div>
  );
}

/**
 * The hero shot, and the only thing on the page a visitor can actually play
 * with: tick a habit and the reward lands exactly as it would in the app.
 */
export function DashboardPanel() {
  const [done, setDone] = useState<string[]>([]);
  // Keyed so the same badge can replay on a second tick.
  const [burst, setBurst] = useState<{ key: number; xp: number; coins: number } | null>(null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  // Terminal once set, like the app: an entry that exists cannot be unsaved,
  // and the dashboard then offers to read it rather than to write it again.
  const [saved, setSaved] = useState<string | null>(null);
  const draftId = useId();

  const earnedXp = CHECKABLE.filter((item) => done.includes(item.id)).reduce(
    (total, item) => total + item.xp,
    0
  );
  const earnedCoins = CHECKABLE.filter((item) => done.includes(item.id)).reduce(
    (total, item) => total + item.coins,
    0
  );

  const xp = BASE_XP + earnedXp + (saved === null ? 0 : REFLECTION_XP);
  const coins = BASE_COINS + earnedCoins;
  const shownRemaining = useCountUp(Math.max(0, LEVEL_CEILING - xp));
  const shownCoins = useCountUp(coins);
  // 25 for the evening review already written today, plus whatever gets
  // ticked here.
  const shownToday = useCountUp(25 + earnedXp + (saved === null ? 0 : REFLECTION_XP));
  const percent = Math.round(((xp - LEVEL_FLOOR) / (LEVEL_CEILING - LEVEL_FLOOR)) * 100);

  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(null), 1100);
    return () => window.clearTimeout(timer);
  }, [burst]);

  function toggle(item: Checkable) {
    setDone((current) => {
      if (current.includes(item.id)) return current.filter((id) => id !== item.id);
      setBurst({ key: Date.now(), xp: item.xp, coins: item.coins });
      return [...current, item.id];
    });
  }

  function save() {
    const text = draft.trim();
    if (text.length === 0) return;
    setSaved(text);
    setWriting(false);
    setBurst({ key: Date.now(), xp: REFLECTION_XP, coins: 0 });
  }

  return (
    <div className={`${CARD} relative sm:p-7`}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="[font-family:var(--font-nightfall-display)] text-lg font-extrabold text-[#1b1a17]">
            Good evening, Patrick
          </p>
          <p className="text-[0.82rem] tabular-nums text-[#6f6b63]">
            Level {LEVEL} · 24-day streak · {shownCoins} coins
          </p>
        </div>

        <span className={`${PILL} relative`}>
          {shownToday} XP today
          {burst && (
            <span
              key={burst.key}
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 right-0 whitespace-nowrap text-[0.8rem] font-extrabold text-[#3f7d5b] motion-safe:animate-[lq-rise_1.1s_ease-out_forwards] motion-reduce:hidden"
            >
              +{burst.xp} XP{burst.coins > 0 && ` · +${burst.coins}`}
            </span>
          )}
        </span>
      </div>

      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-[#f3efe6]">
        <div
          className="h-full rounded-full bg-[#d1870b] transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-[0.82rem] tabular-nums text-[#6f6b63]">
        {shownRemaining.toLocaleString("en-US")} XP to Level {LEVEL + 1}
      </p>

      <div className="mt-5 flex flex-col gap-2.5">
        <Row
          emoji="💧"
          label="Drink 2L of water"
          sub="Habit · 24 days running"
          trailing={<Tick done />}
        />

        {CHECKABLE.map((item) => {
          const checked = done.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => toggle(item)}
              aria-pressed={checked}
              className={`${ROW} w-full cursor-pointer text-left transition-colors hover:border-[#e0d8c6] hover:bg-[#fdfcf9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d1870b]`}
            >
              <span aria-hidden="true" className="shrink-0 text-lg">{item.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.95rem] font-semibold text-[#1b1a17]">
                  {item.label}
                </span>
                <span className="block text-[0.8rem] font-medium text-[#6f6b63]">
                  {item.sub} · +{item.xp} XP{item.coins > 0 && `, +${item.coins} coins`}
                </span>
              </span>
              <Tick done={checked} />
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 rounded-[0.9rem] border border-[#eae5da] px-4 py-4">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[#9a6200]">
          Today&apos;s question
        </p>
        <p className="mt-2 [font-family:var(--font-nightfall-display)] text-[1.1rem] font-bold leading-snug text-[#1b1a17]">
          {REFLECTION_QUESTION}
        </p>
        {saved === null && !writing && (
          <button
            type="button"
            onClick={() => setWriting(true)}
            className="mt-3 cursor-pointer text-[0.88rem] font-bold text-[#9a6200] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d1870b]"
          >
            Write about it →
          </button>
        )}

        {writing && (
          <div className="mt-3">
            <textarea
              id={draftId}
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={3}
              aria-label={REFLECTION_QUESTION}
              placeholder="Whatever comes to mind. No one else reads this."
              className="w-full resize-none rounded-xl border border-[#eae5da] bg-[#fdfcf9] px-3.5 py-3 text-[0.92rem] leading-6 text-[#1b1a17] placeholder:text-[#8d887f] focus:border-[#d1870b] focus:outline-none focus:ring-2 focus:ring-[#d1870b]/30"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={save}
                disabled={draft.trim().length === 0}
                className="cursor-pointer rounded-lg bg-[#d1870b] px-4 py-2 text-[0.85rem] font-bold text-[#1b1a17] transition-colors hover:bg-[#c07b08] disabled:cursor-default disabled:opacity-45"
              >
                Save reflection
              </button>
            </div>
          </div>
        )}

        {saved !== null && (
          <div className="mt-3">
            <p className="whitespace-pre-wrap rounded-xl border border-[#eae5da] bg-[#fdfcf9] px-3.5 py-3 text-[0.92rem] leading-6 text-[#1b1a17]">
              {saved}
            </p>
            <p className="mt-2 text-[0.78rem] font-semibold text-[#3f7d5b]">
              Saved · +{REFLECTION_XP} XP
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Templates ────────────────────────────────────────────────────────────
//
// Every field below is the wording the seeded template really carries, given
// by the app's author -- nothing here is a paraphrase, because a made-up line
// would be the one thing on this page a visitor could catch us on.

interface TemplateTab {
  id: string
  emoji: string
  name: string
  xp: number
  fields: string[]
}

const TEMPLATES: TemplateTab[] = [
  {
    id: "morning",
    emoji: "🌅",
    name: "Morning Reflection",
    xp: 25,
    fields: [
      "How are you feeling right now?",
      "Energy level?",
      "I'm grateful for…",
      "I'm also grateful for…",
      "And grateful for…",
      "What is my ONE most important task today?",
      "Today's positive affirmation",
    ],
  },
  {
    id: "evening",
    emoji: "🌙",
    name: "Evening Review",
    xp: EVENING_XP,
    fields: eveningFields.map((field) => field.label),
  },
  {
    id: "weekly",
    emoji: "📝",
    name: "Weekly Review",
    xp: 50,
    fields: [
      "Best moment of the week",
      "Biggest struggle this week",
      "What I want to do differently next week",
      "Overall week rating",
      "Free reflection",
    ],
  },
  {
    id: "quick",
    emoji: "💡",
    name: "Quick Insight",
    xp: 5,
    fields: ["One insight or thought worth remembering"],
  },
];

/**
 * Space enough for the longest template, so switching tabs swaps the fields
 * without moving everything below the panel. One field against seven is a
 * jump of a couple of hundred pixels otherwise. A floor, not a cap: a field
 * that wraps on a narrow screen still grows the panel.
 */
const FIELD_ROW = 2.7; // rem, one single-line field including its border
const FIELD_GAP = 0.5; // rem, the gap between two of them
const MAX_FIELDS = Math.max(...TEMPLATES.map((template) => template.fields.length));
const FIELDS_MIN_HEIGHT = `${MAX_FIELDS * FIELD_ROW + (MAX_FIELDS - 1) * FIELD_GAP}rem`;

/** Templates, switchable, with the XP each one actually pays. */
export function TemplatesPanel() {
  const [activeId, setActiveId] = useState(TEMPLATES[1].id);
  const active = TEMPLATES.find((template) => template.id === activeId) ?? TEMPLATES[0];
  const panelId = useId();

  return (
    <div className={CARD}>
      <div role="tablist" aria-label="Journal templates" className="flex flex-wrap gap-1.5">
        {TEMPLATES.map((template) => {
          const selected = template.id === active.id;
          return (
            <button
              key={template.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId}
              onClick={() => setActiveId(template.id)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-[0.78rem] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--shot-gold,#d1870b)] ${
                selected
                  ? "bg-[color:var(--shot-ink,#1b1a17)] text-white"
                  : "bg-[color:var(--shot-soft,#f3efe6)] text-[color:var(--shot-muted,#6f6b63)] hover:text-[color:var(--shot-ink,#1b1a17)]"
              }`}
            >
              <span aria-hidden="true" className="mr-1">{template.emoji}</span>
              {template.name}
            </button>
          );
        })}
      </div>

      <div id={panelId} role="tabpanel" className="mt-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="[font-family:var(--font-nightfall-display)] text-lg font-extrabold text-[color:var(--shot-ink,#1b1a17)]">
            {active.name}
          </p>
          <span className={PILL}>+{active.xp} XP</span>
        </div>

        <div
          key={active.id}
          className="mt-3 flex flex-col gap-2 motion-safe:animate-[lq-fade_260ms_ease-out]"
          style={{ minHeight: FIELDS_MIN_HEIGHT }}
        >
          {active.fields.map((field) => (
            <p
              key={field}
              className="rounded-xl border border-[color:var(--shot-soft,#f3efe6)] px-3.5 py-2.5 text-[0.88rem] text-[color:var(--shot-muted,#6f6b63)]"
            >
              {field}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A week of habits, paid at the rate the streak has earned. */
export function StreakPanel() {
  const week = [
    { day: "M", state: "done" },
    { day: "T", state: "done" },
    { day: "W", state: "done" },
    { day: "T", state: "done" },
    { day: "F", state: "done" },
    { day: "S", state: "today" },
    { day: "S", state: "open" },
  ] as const;

  const dotClass = {
    done: "bg-[color:var(--shot-leaf,#eaf3ed)] text-[color:var(--shot-green,#3f7d5b)]",
    today: "bg-[color:var(--shot-gold,#d1870b)] text-[color:var(--shot-ink,#1b1a17)]",
    open: "bg-[color:var(--shot-soft,#f3efe6)] text-[color:var(--shot-muted,#6f6b63)]",
  };

  // Derived rather than typed, so the number beside each habit is what the
  // app would actually pay at this streak — the comment at the top of the
  // file promises as much, and a typed "+20" had already drifted from it.
  const streak = 24;
  const reward = calculateHabitCheckInXp(streak);

  return (
    <div className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="[font-family:var(--font-nightfall-display)] text-lg font-extrabold text-[color:var(--shot-ink,#1b1a17)]">
          This week
        </p>
        <p className="text-[0.82rem] tabular-nums text-[color:var(--shot-muted,#6f6b63)]">{streak} days running</p>
      </div>

      <div className="mt-4 flex gap-1.5">
        {week.map((entry, index) => (
          <span
            key={index}
            className={`grid size-8 flex-1 place-items-center rounded-lg text-[0.7rem] font-bold ${dotClass[entry.state]}`}
          >
            {entry.day}
          </span>
        ))}
      </div>
      <p className="mt-2.5 text-[0.8rem] text-[color:var(--shot-muted,#6f6b63)]">
        Every check-in pays {reward.xp} XP at this streak — up from 10 on day one.
      </p>

      <div className="mt-4 flex flex-col gap-2.5">
        <Row emoji="💧" label="Drink 2L of water" trailing={<span className={PILL_GREEN}>+{reward.xp} XP</span>} />
        <Row emoji="📖" label="Read 10 pages" trailing={<span className={PILL_GREEN}>+{reward.xp} XP</span>} />
        <Row emoji="🏃" label="Move for 20 minutes" trailing={<span className={PILL}>+{reward.coins} coins</span>} />
      </div>
    </div>
  );
}

/**
 * The day's question — and the same "give me a different one" the dashboard
 * has, drawing on the same authored list rather than a marketing copy of it.
 */
export function ReflectionPanel({ onWrite, saved }: {
  onWrite?: (question: string) => void
  saved?: { question: string; answer: string } | null
} = {}) {
  const [prompt, setPrompt] = useState<ReflectionPrompt>(REFLECTION_PROMPTS[2]);

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[color:var(--shot-accent,#9a6200)]">
          Today&apos;s question
        </p>
        {!saved && <button
          type="button"
          onClick={() => setPrompt((current) => randomReflectionPrompt(current.id))}
          className="-mt-1 flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[color:var(--shot-edge,#eae5da)] px-2.5 py-1 text-[0.72rem] font-bold text-[color:var(--shot-muted,#6f6b63)] transition-colors hover:border-[color:var(--shot-line,#d9d2c4)] hover:text-[color:var(--shot-ink,#1b1a17)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--shot-gold,#d1870b)]"
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          Another one
        </button>}
      </div>

      <p
        key={prompt.id}
        className="mt-2 min-h-[3.4em] [font-family:var(--font-nightfall-display)] text-[1.3rem] font-bold leading-snug text-[color:var(--shot-ink,#1b1a17)] motion-safe:animate-[lq-fade_260ms_ease-out]"
      >
        {saved?.question ?? prompt.text}
      </p>

      <div className="mt-4 rounded-xl border border-dashed border-[color:var(--shot-edge,#eae5da)] px-3.5 py-4">
        <p className="text-[0.92rem] text-[color:var(--shot-muted,#6f6b63)]">
          {saved?.answer ?? "Whatever comes to mind. No one else reads this."}
        </p>
      </div>

      {onWrite ? (
        <button type="button" className="mt-3.5 min-h-11 w-full rounded-xl bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary/90" onClick={() => onWrite(saved?.question ?? prompt.text)}>
          {saved ? "Read answer" : "Write about it"}
        </button>
      ) : (
        <p className="mt-3.5 w-full rounded-xl bg-[color:var(--shot-gold,#d1870b)] px-5 py-3 text-center text-[0.92rem] font-bold text-[color:var(--shot-ink,#1b1a17)]">
        Write about it
      </p>
      )}
      <p className="mt-2.5 text-center text-[0.78rem] text-[color:var(--shot-muted,#6f6b63)]">
        {REFLECTION_PROMPTS.length} questions, one a day, in a fixed rotation.
      </p>
    </div>
  );
}

// -- The tool library -----------------------------------------------------
//
// The four tools are the ones in TOOL_REGISTRY, transcribed rather than
// imported: that module pulls all four tool components in with it, and none
// of them belong in this page's bundle. Every title and one-liner below is
// the registry's own wording -- rename a tool there and it has to be renamed
// here too.
const TOOLS = [
  {
    id: "vision",
    title: "Vision",
    icon: Compass,
    description: "Write down where you are headed, and revisit how it has changed.",
  },
  {
    id: "limiting-beliefs",
    title: "Limiting Beliefs",
    icon: Unlock,
    description: "Name a belief that's holding you back, challenge it, and write a better one.",
  },
  {
    id: "time-audit",
    title: "Time Audit",
    icon: Clock,
    description: "Log a day in 15-minute blocks and see where the time actually goes.",
  },
  {
    id: "goal-breakdown",
    title: "Goal Breakdown",
    icon: Target,
    description: "Take a life goal apart into sub-goals and the actions that get you there.",
  },
];

/** The library, with the four tools the app ships and their own wording. */
export function ToolsPanel() {
  const [activeId, setActiveId] = useState(TOOLS[1].id);
  const active = TOOLS.find((tool) => tool.id === activeId) ?? TOOLS[0];
  const panelId = useId();

  return (
    <div className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="[font-family:var(--font-nightfall-display)] text-lg font-extrabold text-[color:var(--shot-ink,#1b1a17)]">
          Tools
        </p>
        <span className="text-[0.82rem] text-[color:var(--shot-muted,#6f6b63)]">{TOOLS.length} in the library</span>
      </div>

      <div
        role="tablist"
        aria-label="Tools"
        aria-orientation="vertical"
        className="mt-4 flex flex-col gap-2"
      >
        {TOOLS.map((tool) => {
          const selected = tool.id === active.id;
          const Icon = tool.icon;
          return (
            <button
              key={tool.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId}
              onClick={() => setActiveId(tool.id)}
              // The border colour lives in one branch or the other rather than
              // in a shared class plus an override: two border-colour utilities
              // on one element is a fight settled by stylesheet order, not by
              // which one is written last.
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--shot-gold,#d1870b)] ${
                selected
                  ? "border-[color:var(--shot-line,#d9d2c4)] bg-[color:var(--shot-tint,#fdf4e2)]"
                  : "border-[color:var(--shot-soft,#f3efe6)] bg-white hover:border-[color:var(--shot-edge,#eae5da)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                  selected ? "bg-white text-[color:var(--shot-accent,#9a6200)]" : "bg-[color:var(--shot-soft,#f3efe6)] text-[color:var(--shot-muted,#6f6b63)]"
                }`}
              >
                <Icon className="size-4" />
              </span>
              <span className="text-[0.95rem] font-semibold text-[color:var(--shot-ink,#1b1a17)]">{tool.title}</span>
            </button>
          );
        })}
      </div>

      <p
        id={panelId}
        role="tabpanel"
        key={active.id}
        className="mt-3 min-h-[3.2em] rounded-xl border border-dashed border-[color:var(--shot-edge,#eae5da)] px-3.5 py-3 text-[0.88rem] leading-relaxed text-[color:var(--shot-muted,#6f6b63)] motion-safe:animate-[lq-fade_260ms_ease-out]"
      >
        {active.description}
      </p>
    </div>
  );
}

// -- Metrics and learnings ------------------------------------------------
//
// A metric is a number tracked over time against a target. Which
// bars count as met is metTarget()'s decision rather than this file's, so the
// green here is the green a visitor would get for the same week.
const SLEEP_TARGET = 7.5;
const SLEEP_UNIT = "h";
/** The chart's ceiling. A little above the best night, so the bar has room. */
const SLEEP_SCALE = 9;
const SLEEP = [
  { day: "M", value: 6.5 },
  { day: "T", value: 7 },
  { day: "W", value: 8 },
  { day: "T", value: 7.5 },
  { day: "F", value: 6 },
  { day: "S", value: 8.5 },
  { day: "S", value: 7.5 },
];

/** One tracked number against its target, and the marks left on the entries. */
export function MetricsPanel() {
  const met = SLEEP.filter((night) => metTarget(night.value, SLEEP_TARGET, "at_least")).length;

  return (
    <div className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="[font-family:var(--font-nightfall-display)] text-lg font-extrabold text-[color:var(--shot-ink,#1b1a17)]">
          Hours of sleep
        </p>
        <span className={PILL}>
          at least {SLEEP_TARGET}
          {SLEEP_UNIT}
        </span>
      </div>

      <div className="relative mt-4 h-28">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 border-t border-dashed border-[color:var(--shot-line,#d9d2c4)]"
          style={{ bottom: `${(SLEEP_TARGET / SLEEP_SCALE) * 100}%` }}
        />
        <div className="flex h-full items-end gap-1.5">
          {SLEEP.map((night, index) => (
            <div key={index} className="flex h-full flex-1 flex-col justify-end">
              <div
                className={`rounded-t-md ${
                  metTarget(night.value, SLEEP_TARGET, "at_least")
                    ? "bg-[color:var(--shot-green,#3f7d5b)]"
                    : "bg-[color:var(--shot-edge,#eae5da)]"
                }`}
                style={{ height: `${(night.value / SLEEP_SCALE) * 100}%` }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-1.5 flex gap-1.5">
        {SLEEP.map((night, index) => (
          <span key={index} className="flex-1 text-center text-[0.7rem] font-bold text-[color:var(--shot-muted,#6f6b63)]">
            {night.day}
          </span>
        ))}
      </div>
      <p className="mt-2.5 text-[0.8rem] text-[color:var(--shot-muted,#6f6b63)]">
        {met} of {SLEEP.length} nights on target this week.
      </p>

      <div className="mt-4 border-t border-[color:var(--shot-soft,#f3efe6)] pt-4">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[color:var(--shot-accent,#9a6200)]">
          Marked while reflecting
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {INSIGHT_TYPES.map((type) => (
            <span
              key={type.value}
              className="rounded-full bg-[color:var(--shot-soft,#f3efe6)] px-2.5 py-1 text-[0.76rem] font-bold text-[color:var(--shot-muted,#6f6b63)]"
            >
              {type.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// -- Tasks and the day planner --------------------------------------------
//
// The window is the planner's own default day, 08:00 to 18:00 (the DEFAULT
// metadata in src/lib/today-plan.ts), and a finished task pays the same 5 XP
// the dashboard panel at the top of this file pays for one.
const DAY_START = "08:00";
const DAY_END = "18:00";

const BLOCKS = [
  { time: "09:00", title: "Deep work — the pitch deck" },
  { time: "11:30", title: "Inbox and admin" },
];

const TASKS: Array<{ title: string; priority: "high" | "medium" | "low" }> = [
  { title: "Send the project update", priority: "high" },
  { title: "Book the dentist", priority: "low" },
];

const PRIORITY_CLASS: Record<string, string> = {
  high: "bg-[color:var(--shot-tint,#fdf4e2)] text-[color:var(--shot-accent,#9a6200)]",
  medium: "bg-[color:var(--shot-soft,#f3efe6)] text-[color:var(--shot-muted,#6f6b63)]",
  low: "bg-[color:var(--shot-soft,#f3efe6)] text-[color:var(--shot-muted,#6f6b63)]",
};

/** Tomorrow, blocked out, with the tasks still waiting for a slot. */
export function PlannerPanel({ walkTime = "14:00" }: { walkTime?: string } = {}) {
  const blocks = [...BLOCKS, { time: walkTime, title: "Move for 20 minutes" }]
    .sort((a, b) => a.time.localeCompare(b.time));
  return (
    <div className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="[font-family:var(--font-nightfall-display)] text-lg font-extrabold text-[color:var(--shot-ink,#1b1a17)]">
          Tomorrow
        </p>
        <span className="text-[0.82rem] tabular-nums text-[color:var(--shot-muted,#6f6b63)]">
          {DAY_START} – {DAY_END}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-2">
        {blocks.map((block) => (
          <div key={block.time} className="flex items-center gap-3">
            <span className="w-12 shrink-0 text-[0.78rem] font-bold tabular-nums text-[color:var(--shot-muted,#6f6b63)]">
              {block.time}
            </span>
            <span className="min-w-0 flex-1 rounded-xl border-l-[3px] border-[color:var(--shot-gold,#d1870b)] bg-[color:var(--shot-sheet,#faf7f0)] px-3 py-2.5 text-[0.9rem] font-semibold text-[color:var(--shot-ink,#1b1a17)]">
              {block.title}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4 border-t border-[color:var(--shot-soft,#f3efe6)] pt-4">
        <p className="text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[color:var(--shot-accent,#9a6200)]">
          Waiting for a slot
        </p>
        <div className="mt-2.5 flex flex-col gap-2">
          {TASKS.map((task) => (
            <div key={task.title} className={ROW}>
              <Tick done={false} />
              <span className="min-w-0 flex-1 text-[0.95rem] font-semibold text-[color:var(--shot-ink,#1b1a17)]">
                {task.title}
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[0.72rem] font-bold ${PRIORITY_CLASS[task.priority]}`}
              >
                {task.priority}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
