-- Users can choose as many focus areas as they like; there were three at most
-- (20261227120000_user_personalization.sql). The new bound only keeps junk out
-- and leaves room for more areas than the eight there are.
alter table public.user_personalization
  drop constraint if exists user_personalization_focus_areas_check;
alter table public.user_personalization
  add constraint user_personalization_focus_areas_check check (cardinality(focus_areas) <= 50);
