# Journal insight defaults per field: design

Sub-project 3 of the journal overhaul. A template can say, per text field, which insight type an answer gets by default: Win, Problem, Learning, Decision or Idea. The answer is then marked automatically, and the person can still change or remove the mark before saving.

## Decisions

- **Visible at once.** On a new entry, a field with a default starts with that type. As soon as there is text, the existing marker chip under the field shows it (for example "Win"). The person can change it, add topics or remove it through the existing InsightMarker dialog. Whatever is set at save time is stored.
- **Who sets defaults.**
  - Own templates: the owner sets a default per field in the template builder.
  - System templates: admins set only the default per field, from a dialog on the system template page. Everything else about system templates stays locked.
- **Out of scope.**
  - The dashboard quick reflection (`src/lib/reflection-entry.ts`) has no marker chip and stays unmarked.
  - No per-user defaults for system templates.

## Data

- New key `defaultInsightType` in `template_fields.config` (jsonb). It applies only to `text`, `textarea` and `markdown` fields. No migration.
- The value is one of the `InsightType` values (`learning`, `problem`, `idea`, `decision`, `win`). "No default" means the key is absent.
- New helper in `src/lib/insights.ts`:
  - `INSIGHT_DEFAULT_FIELD_TYPES = ['text', 'textarea', 'markdown']`.
  - `fieldDefaultInsightType(field: { field_type: string; config: unknown }): InsightType | null`. It returns the type only for those field types and only when `isInsightType` accepts the stored value. Anything else returns `null`.
- Duplicating a template copies the key, because both copy paths already copy `config` (`template-builder.tsx` save for a system template, `template-list.tsx` duplicate).

## Filling in a journal

All changes are in `src/components/journal/entry-form.tsx`.

- **New entries.** `createInitialValues` sets `insight_type` to `fieldDefaultInsightType(field)` instead of `null`. `topic_tags` stays `[]`, `insight_marked_at` stays `null`, `insight_is_favorite` stays `false`.
- **Marker chip.** No change to `InsightMarker` or `FieldRenderer`. They already show the chip when the text is non-empty and render the stored type.
- **Removing.** "Remove" in the marker sets `insight_type` to `null`. While the answer has text, a removed type does not come back.
- **Clearing the answer.** `FieldRenderer.updateTextValue` already resets the mark (type, topics, marked-at, favourite) when the text becomes empty. It now resets `insight_type` to `fieldDefaultInsightType(field)` instead of `null`; topics, marked-at and favourite still reset as today. A cleared answer starts over, so typing again shows the default. This applies to new and edited entries alike.
- **Editing an entry.** `existingResponses` is used as stored. No default is applied on load (see "Clearing the answer" for the one exception).
- **Drafts.** A restored draft is used as stored. It already carries `insight_type` (validated in `journal-wizard.tsx`).
- **Dirty check.** The defaults are part of the initial values, so an untouched form is still not dirty.
- **Save guard.** In the response mapping at submit, a `text`, `textarea` or `markdown` field whose `value_text` is empty after trim saves `insight_type: null` (and so no topics, no `insight_marked_at`, no favourite). Without this guard, an empty answer with a default would appear as an empty insight under `/journal/insights`. The guard also applies when a person marked an answer by hand and then cleared the text; that answer was already hidden from the marker and should not be stored as an insight either.
- **Notion export.** Auto-marked wins, ideas and learnings go through the existing export like hand-marked ones. Nothing changes in `src/lib/integrations/`.

## Template builder (own templates)

- New component `src/components/template-builder/insight-default-select.tsx`: `InsightDefaultSelect({ id, value, onChange, disabled? })`.
  - A native `<select>` with the same classes as the existing selects in `field-config-editor.tsx`.
  - Options: "Nothing" (empty value) and the five types from `INSIGHT_TYPES`, in that order, by label.
  - `onChange(value: InsightType | null)`.
- `field-config-editor.tsx`: for `text`, `textarea` and `markdown` fields, a section labelled **"Automatically mark as"** with helper text "New answers start with this mark. It can still be changed while writing." It uses `InsightDefaultSelect`.
  - Choosing a type sets `config.defaultInsightType`.
  - Choosing "Nothing" removes the key from `config` (not stored as `null`).
- The builder save stores `config` as today. The builder preview does not change.

## System templates (admins)

### Page and dialog

- `src/app/(app)/journal/templates/[id]/edit/page.tsx`: when the template `is_system`, and `showAdminUi(user)` and `hasTrustedAdminRole(user)` are both true, the page header shows an outline button **"Insight defaults"**. Both checks are needed, because the route below only accepts the trusted role and admin preview mode must hide admin UI.
- The button opens `src/components/template-builder/system-insight-defaults-dialog.tsx`: `SystemInsightDefaultsDialog({ templateId, templateName, fields })`. `fields` are the template's `text`, `textarea` and `markdown` fields as `{ id, label, defaultInsightType }`, in sort order.
  - Built on `src/components/ui/dialog.tsx`, following the editor dialogs in `HabitEditorDialog.tsx` and `TaskEditorDialog.tsx`.
  - Title "Insight defaults", description "New entries of {templateName} start with these marks."
  - One row per field: the label and an `InsightDefaultSelect`.
  - A template with no such fields shows "This journal has no text fields." and no save button.
  - **Save** sends only the changed fields; with nothing changed it just closes the dialog. While saving, the button is disabled and reads "Saving…". On success the dialog closes and the page refreshes (`router.refresh()`). On error the route's error message shows inside the dialog (`role="alert"`), and the dialog stays open with the chosen values. (No toast: the journal pages mount no `Toaster`; only `JarvisShell` does.)
- The rest of the system template page (the duplicate flow) is unchanged.

### Route

`PATCH /api/admin/templates/[id]/insight-defaults`, in `src/app/api/admin/templates/[id]/insight-defaults/route.ts`.

- **Body:** `{ fields: Array<{ fieldId: string; defaultInsightType: InsightType | null }> }`, 1 to 50 entries.
- **Order of checks:**
  1. `authenticatedAdminApi()`: `401` without a user, `403` without trusted admin.
  2. Body shape: `400` when `fields` is missing, empty, longer than 50, has duplicate `fieldId`s, or holds a value that is neither `null` nor an `InsightType`.
  3. `createServiceClient()`: `503` when it returns `null`.
  4. Load the template by id: `404` when missing, `403` when it is not `is_system`.
  5. Load the listed fields with `template_id = id`: `400` when any field is missing, belongs to another template, or is not `text`, `textarea` or `markdown`.
- **Write:** for each field, merge into its current `config`. Set `defaultInsightType` to the type, or delete the key for `null`. No other key or column is touched.
- **Response:** `200` with `{ fields: Array<{ fieldId, defaultInsightType }> }` as stored.
- **Errors:** a failed read or write answers `500` with `"Insight defaults could not be saved."`. Database error text is not returned.

The service client is needed because the `template_fields` RLS policies are not in the repository migrations, and a session client cannot be assumed to write rows of system templates.

## Tests

- New `src/lib/insights.test.ts`: `fieldDefaultInsightType` returns the type for each text-like field type; returns `null` for other field types, for a missing key and for an unknown value.
- New `entry-form-insights.test.tsx` (own fake client that records the `journal_responses` insert):
  - A new entry with a default shows the type in the marker chip after typing.
  - A field without a default shows the unmarked chip.
  - Removing the mark and saving stores `insight_type: null`.
  - Saving with an empty answer stores no insight, even with a default.
  - Clearing an answer and typing again shows the default again.
  - Editing an existing entry keeps the stored type and does not apply the default.
- `field-renderer.test.tsx`: clearing the text resets the mark to the field default (or `null` without one) and clears topics, marked-at and favourite.
- `field-config-editor.test.tsx`: the "Automatically mark as" select shows for text, textarea and markdown, not for other types; choosing a type sets the key; choosing "Nothing" removes it.
- `system-insight-defaults-dialog.test.tsx`: rows per field, the empty state, save sends only changed fields, the error keeps the dialog open.
- `route.test.ts` for the new route: 401, 403 (non-admin), 400 (bad body, foreign field, non-text field), 503 (no service client), 404, 403 (not a system template), and a successful merge that leaves other `config` keys intact and deletes the key for `null`.

## Docs

- `docs/features/journal.md`:
  - "Templates": the "Automatically mark as" setting and the admin dialog for system templates.
  - "Insights and learnings": defaults on new entries, the save guard for empty answers.
- `docs/routes.md`: the new admin route.
- `docs/backend/api.md`: request, response and status codes of the route.
- `docs/backend/auth-security.md`: the route joins the list of admin-only API routes, and uses the service client.
- `docs/backend/data-model.md`: the `defaultInsightType` key in `template_fields.config`.
- `docs/operations/testing.md`: the new and extended tests.
- `docs/reference/repository-map.md`: the new components and the route folder.
- `docs/README.md` "Last verified" stays untouched.
