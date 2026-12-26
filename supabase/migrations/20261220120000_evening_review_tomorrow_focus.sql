-- Marks the Evening Review's "Tomorrow I will focus on..." field so the
-- planner can carry its answer into the next day's main focus
-- (config.tomorrowFocus, read by src/lib/carry-over.ts).
--
-- The Evening Review template was made by hand, so the field is found by the
-- template set in ritual_settings and by its label. Idempotent: a field that
-- already carries the flag is left alone, and nothing changes when there is
-- no such field.
update public.template_fields as field
set config = coalesce(field.config, '{}'::jsonb) || '{"tomorrowFocus": true}'::jsonb
from public.ritual_settings as setting
where setting.ritual = 'evening_review'
  and setting.template_id is not null
  and field.template_id = setting.template_id
  and field.field_type in ('text', 'textarea')
  and lower(trim(field.label)) like 'tomorrow i will focus on%'
  and coalesce(field.config ->> 'tomorrowFocus', 'false') <> 'true';
