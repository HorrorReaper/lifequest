-- Two things a new user could not do in production. Safe to run more than once.

-- 1. Goals. 20260922120000_open_goals_to_all_users.sql already opened them to
-- everyone, but it shares its timestamp with 20260922120000_challenge_engine.sql
-- and was never run in production, so creating a goal still failed there for
-- everyone but admins. Repeated here; ownership stays the boundary.

drop policy if exists "Admins can read their own goals" on public.goals;
drop policy if exists "Admins can create their own goals" on public.goals;
drop policy if exists "Admins can update their own goals" on public.goals;
drop policy if exists "Admins can delete their own goals" on public.goals;

drop policy if exists "Users can read their own goals" on public.goals;
create policy "Users can read their own goals"
on public.goals
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own goals" on public.goals;
create policy "Users can create their own goals"
on public.goals
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own goals" on public.goals;
create policy "Users can update their own goals"
on public.goals
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own goals" on public.goals;
create policy "Users can delete their own goals"
on public.goals
for delete
to authenticated
using ((select auth.uid()) = user_id);

-- 2. Lessons. The function pays fixed rewards per lesson id and knew only the
-- first five; the eight habit lessons added later ended in "Unknown lesson id",
-- so their quiz could not be completed. The values match src/lib/lessons.ts,
-- which src/lib/lessons.test.ts checks.

create or replace function public.complete_lesson_reward(p_lesson_id text)
returns table(total_xp integer, coins integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_title text;
  v_xp integer;
  v_reward_coins integer;
  v_current_total_xp integer;
  v_current_coins integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  case p_lesson_id
    when 'daily-journaling' then
      v_title := 'The Power of Daily Journaling'; v_xp := 75; v_reward_coins := 30;
    when 'building-streaks' then
      v_title := 'Building Unbreakable Habits'; v_xp := 75; v_reward_coins := 30;
    when 'morning-vs-evening' then
      v_title := 'Morning vs. Evening Journaling'; v_xp := 100; v_reward_coins := 40;
    when 'mindful-goal-setting' then
      v_title := 'Mindful Goal Setting'; v_xp := 100; v_reward_coins := 40;
    when 'writers-block' then
      v_title := 'Overcoming Writer''s Block'; v_xp := 125; v_reward_coins := 50;
    when 'habit-daily-planning' then
      v_title := 'The 3-Minute Daily Plan'; v_xp := 50; v_reward_coins := 20;
    when 'habit-water-first' then
      v_title := 'Water First'; v_xp := 50; v_reward_coins := 20;
    when 'habit-protein-anchor' then
      v_title := 'The Protein Anchor'; v_xp := 50; v_reward_coins := 20;
    when 'habit-mobility-reset' then
      v_title := 'The 5-Minute Mobility Reset'; v_xp := 50; v_reward_coins := 20;
    when 'habit-read-10-pages' then
      v_title := 'Read 10 Pages'; v_xp := 50; v_reward_coins := 20;
    when 'habit-sleep-shutdown' then
      v_title := 'The Sleep Shutdown'; v_xp := 50; v_reward_coins := 20;
    when 'habit-deep-work-sprint' then
      v_title := 'One Deep Work Sprint'; v_xp := 50; v_reward_coins := 20;
    when 'habit-gratitude-rep' then
      v_title := 'One Gratitude Rep'; v_xp := 50; v_reward_coins := 20;
    else
      raise exception 'Unknown lesson id';
  end case;

  insert into public.lesson_completions (user_id, lesson_id, xp_awarded, coins_awarded)
  values (v_user_id, p_lesson_id, v_xp, v_reward_coins);

  update public.profiles p
  set total_xp = coalesce(p.total_xp, 0) + v_xp,
      updated_at = now()
  where p.id = v_user_id
  returning p.total_xp into v_current_total_xp;

  insert into public.city_states (user_id, coins)
  values (v_user_id, v_reward_coins)
  on conflict (user_id) do update
  set coins = public.city_states.coins + excluded.coins,
      updated_at = now()
  returning public.city_states.coins into v_current_coins;

  insert into public.xp_events (user_id, source_type, source_id, xp_amount, description)
  values (v_user_id, 'lesson', null, v_xp, 'Lesson completed: ' || v_title);

  total_xp := v_current_total_xp;
  coins := v_current_coins;
  return next;
end;
$$;

grant execute on function public.complete_lesson_reward(text) to authenticated;
