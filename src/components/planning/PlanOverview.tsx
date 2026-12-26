"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PRIORITY_LABELS, type TodayPlanOutcome } from "@/lib/today-plan";
import type { DayPlanBlock } from "@/lib/types";

interface PlanOverviewProps {
  intention: string;
  outcomes: readonly TodayPlanOutcome[];
  blocks: readonly DayPlanBlock[];
  onAdjust: () => void;
  disabled?: boolean;
}

/**
 * The morning check-in's last step: the plan made the evening before at a
 * glance. Starting the day is the planner's footer button; adjusting leads
 * into the full ritual's priorities and timeline.
 */
export function PlanOverview({ intention, outcomes, blocks, onAdjust, disabled = false }: PlanOverviewProps) {
  const priorities = outcomes.filter((outcome) => outcome.title.trim());
  const sorted = blocks.slice().sort((a, b) => a.start_time.localeCompare(b.start_time));

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <Card className="rounded-3xl">
        <CardContent className="space-y-5 p-5 sm:p-6">
          {intention.trim() && (
            <section className="space-y-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Intention</h2>
              <p className="text-base">{intention.trim()}</p>
            </section>
          )}

          {priorities.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Priorities</h2>
              <ul aria-label="Priorities" className="space-y-1.5">
                {priorities.map((outcome) => (
                  <li key={outcome.id} className="flex items-baseline gap-2 text-sm">
                    <span className="shrink-0 font-semibold text-primary">{PRIORITY_LABELS[outcome.role]}</span>
                    <span className="min-w-0 break-words">{outcome.title.trim()}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeline</h2>
            {sorted.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing on the timeline yet.</p>
            ) : (
              <ul aria-label="Timeline" className="space-y-1.5">
                {sorted.map((block) => (
                  <li key={block.id} className="flex items-baseline gap-3 text-sm">
                    <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
                      {block.start_time}–{block.end_time}
                    </span>
                    <span className="min-w-0 break-words">{block.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardContent>
      </Card>

      <Button type="button" variant="outline" size="lg" onClick={onAdjust} disabled={disabled} className="h-12 justify-self-start">
        <SlidersHorizontal aria-hidden="true" className="mr-1.5 size-4" />
        Adjust plan
      </Button>
    </div>
  );
}
