-- Two built-in templates are called "Weekly Review": the original from April
-- and the one the weekly ritual uses (20260918120000). Both showed up wherever
-- a template is picked. The original has no entries; it is switched off, not
-- deleted, so anything that still points at it keeps working. The ritual's
-- template takes its place in the order.
--
-- Safe to run more than once.

update public.journal_templates
set is_active = false
where id = '1fe0ac1c-31aa-492f-92fa-27c8a918567a'
  and is_system;

update public.journal_templates
set sort_order = 3
where id = '5c1c3f0e-9a4b-4d7e-8f21-7b3e2a6d9c01'
  and is_system;
