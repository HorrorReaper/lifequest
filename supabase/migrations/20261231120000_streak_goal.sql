-- The streak length a user is heading for, picked on the streak trail
-- (docs/features/gamification.md, "Streak goal"). Null means no goal. The
-- stops on offer come from src/lib/streak.ts and are not checked here; the
-- bound only keeps junk out. Covered by the policies and grants of
-- 20261227120000_user_personalization.sql.
alter table public.user_personalization
  add column if not exists streak_goal smallint
  check (streak_goal between 1 and 1000);
