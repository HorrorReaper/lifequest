-- The prompt library (docs/features/prompt-library.md): answers to a prompt
-- are ordinary journal entries on their own system template, and the entry
-- keeps the prompt it answers. The prompts themselves are in the code
-- (src/lib/prompts/library.ts).
--
-- * A system template "Journal Prompt" with fixed ids
--   (PROMPT_TEMPLATE_ID in src/lib/prompts/categories.ts): one long answer.
--   Entries go through the normal journal pipeline, so they earn XP and
--   count for the streak.
-- * journal_entries.prompt_text: the prompt as it was worded when the entry
--   was written, so rewording or removing it later changes no old entry.
--   Null for every entry that answers no library prompt.

alter table public.journal_entries
  add column if not exists prompt_text text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'journal_entries_prompt_text_length'
      and conrelid = 'public.journal_entries'::regclass
  ) then
    alter table public.journal_entries
      add constraint journal_entries_prompt_text_length
      check (prompt_text is null or char_length(prompt_text) between 1 and 500);
  end if;
end;
$$;

insert into public.journal_templates (
  id, user_id, name, description, entry_type, icon,
  is_default, is_system, xp_reward, sort_order, is_active
)
values (
  '6b0f3a5e-92d1-4c7b-8a46-1e5d7c2f9b30',
  null,
  'Journal Prompt',
  'Your answer to a question from the prompt library.',
  'custom',
  '💡',
  false,
  true,
  10,
  104,
  true
)
on conflict (id) do nothing;

insert into public.template_fields (
  id, template_id, field_type, label, description, placeholder,
  is_required, sort_order, config
)
values (
  '6b0f3a5e-92d1-4c7b-8a46-1e5d7c2f9b31',
  '6b0f3a5e-92d1-4c7b-8a46-1e5d7c2f9b30',
  'textarea',
  'Your answer',
  null,
  'Write whatever comes to mind. There is no wrong answer.',
  true,
  0,
  '{"rows": 10}'::jsonb
)
on conflict (id) do nothing;
