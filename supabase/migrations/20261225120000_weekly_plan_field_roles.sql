-- Marks the Weekly Plan's theme and outcome fields so the dashboard and the
-- day planner can show their answers all week (config.weeklyRole, read by
-- src/lib/weekly-plan.ts).
--
-- By the fixed ids seeded in 20260918120000_create_weekly_ritual_templates.sql.
-- Merges into config and is idempotent; nothing changes where a field does
-- not exist.
update public.template_fields as field
set config = coalesce(field.config, '{}'::jsonb) || jsonb_build_object('weeklyRole', marked.role)
from (
  values
    ('5c7f1b3d-6e8a-4f0b-8d4c-1a3f5b7d9e15'::uuid, 'theme'),
    ('6d8a2c4e-7f9b-4a1c-9e5d-2b4a6c8e0f16'::uuid, 'outcome'),
    ('7e9b3d5f-8a0c-4b2d-8f6e-3c5b7d9f1a17'::uuid, 'outcome'),
    ('8f0c4e6a-9b1d-4c3e-9a7f-4d6c8e0a2b18'::uuid, 'outcome')
) as marked (id, role)
where field.id = marked.id
  and coalesce(field.config ->> 'weeklyRole', '') <> marked.role;
