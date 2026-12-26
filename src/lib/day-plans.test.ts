import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPlanDateStarted, upsertDayPlan } from "@/lib/day-plans";
import { createDefaultTodayPlanMetadata, serializeTodayPlanNotes } from "@/lib/today-plan";

function fakeClient(capture: (row: Record<string, unknown>) => void) {
  return {
    from: () => ({
      upsert: (row: Record<string, unknown>) => {
        capture(row);
        return {
          select: () => ({
            single: async () => ({
              data: {
                id: "plan-1",
                ...row,
                notes: null,
                entry_id: null,
                field_id: null,
                created_at: "2026-07-25T08:00:00.000Z",
              },
              error: null,
            }),
          }),
        };
      },
    }),
  } as unknown as SupabaseClient;
}

describe("upsertDayPlan", () => {
  it("does not clear planning metadata or journal links when optional values are omitted", async () => {
    let payload: Record<string, unknown> = {};
    const client = fakeClient((row) => {
      payload = row;
    });

    await upsertDayPlan(client, "user-1", {
      plan_date: "2026-07-25",
      blocks: [],
    });

    expect(payload).not.toHaveProperty("notes");
    expect(payload).not.toHaveProperty("entry_id");
    expect(payload).not.toHaveProperty("field_id");
  });

  it("allows callers to clear optional values explicitly", async () => {
    let payload: Record<string, unknown> = {};
    const client = fakeClient((row) => {
      payload = row;
    });

    await upsertDayPlan(client, "user-1", {
      plan_date: "2026-07-25",
      blocks: [],
      notes: null,
      entry_id: null,
      field_id: null,
    });

    expect(payload).toMatchObject({
      notes: null,
      entry_id: null,
      field_id: null,
    });
  });
});


function fakeReadClient(result: { data: unknown; error: unknown }, seen: Array<[string, unknown]> = []) {
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      seen.push([column, value]);
      return builder;
    },
    maybeSingle: async () => result,
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

describe("isPlanDateStarted", () => {
  it("reads the user's row for that date", async () => {
    const seen: Array<[string, unknown]> = [];
    await isPlanDateStarted(fakeReadClient({ data: null, error: null }, seen), "user-1", "2026-12-21");
    expect(seen).toEqual([
      ["user_id", "user-1"],
      ["plan_date", "2026-12-21"],
    ]);
  });

  it("is false without a row or with an empty one, true once planned ahead", async () => {
    expect(await isPlanDateStarted(fakeReadClient({ data: null, error: null }), "u", "d")).toBe(false);
    expect(
      await isPlanDateStarted(fakeReadClient({ data: { blocks: [], notes: null }, error: null }), "u", "d")
    ).toBe(false);
    const notes = serializeTodayPlanNotes({
      ...createDefaultTodayPlanMetadata(),
      planned_ahead_at: "2026-12-20T20:00:00Z",
    });
    expect(
      await isPlanDateStarted(fakeReadClient({ data: { blocks: [], notes }, error: null }), "u", "d")
    ).toBe(true);
  });

  it("throws when the read fails", async () => {
    await expect(
      isPlanDateStarted(fakeReadClient({ data: null, error: { message: "offline" } }), "u", "d")
    ).rejects.toBeTruthy();
  });
});
