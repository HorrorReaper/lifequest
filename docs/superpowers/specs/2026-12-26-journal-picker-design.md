# Journal page redesign: design

Sub-project 5 of the journal overhaul. `/journal` keeps its content but gets a look that fits the step flow and the Trail theme, and its four sub-pages become easy to find.

Branch `feat/journal-picker`, off `master`. Direction C1 was chosen from mockups on 2026-12-26: a large card for the recommended reflection, four labelled tiles for the sub-pages, templates as a tile grid, recent entries as a plain list.

## Decisions

- **Sub-pages are visible, not in a menu.** Diary, Insights, Metrics and Templates are four tiles with an icon and a name. A "..." menu was rejected because new users would not recognise it. A segmented switcher was rejected because it would have to stay on the sub-pages too.
- **The recommended template appears once.** It is in the large card and no longer repeated in the grid.
- **Every emoji sits on the same tinted tile,** in the template grid and in the entry list.
- **The recommendation rule does not change.** It still follows the time of day and today's completed entry types.
- **Theme tokens only.** No fixed colours, so every theme gets its own version.
- **Out of scope:** weekly rituals in the recommendation, a "done today" mark per template, changes to the sub-pages, and any database change.

## Page, top to bottom

| Part | Content |
| --- | --- |
| Header | `PageHeader` with today's date as eyebrow and the title "Journal" |
| Recommended card | Icon, "Recommended now" or "Reflect again", name, description, button "Start · +25 XP" |
| Sub-page tiles | Diary, Insights, Metrics, Templates |
| Templates | The other active templates as tiles, then "New template" across the full width |
| Recent entries | The latest five as rows in one card, with "View all" to `/journal/entries` |

### Recommended card

- **Light themes:** `bg-primary` with `text-primary-foreground` and a slight darkening towards the lower right. The button is inverted.
- **Dark theme:** `bg-secondary` with a `bg-primary` button. `--primary` is almost white there, so a primary card would glare.
- **Link:** only the button links, to `/journal/new/[templateId]`.
- **Saved today:** "N reflections already saved today" stays, as a line in the card, and is hidden at zero.
- **From `sm`:** icon and text on the left, button on the right, so the button does not stretch across the page.
- **No description:** "Begin a focused reflection for today."

### Sub-page tiles

- A `<nav aria-label="Journal sections">` with four links in one row at every width.
- Icons as today: `BookHeart`, `BookOpenCheck`, `LineChart`, `LayoutTemplate`.

### Templates

- Two columns on phones, three from `lg`.
- A tile shows icon, name (up to two lines) and XP. From `sm` it also shows the description in up to two lines. Phones leave it out to keep the grid short.
- The labels per entry type ("Set intention", "Close the loop") are dropped.
- "New template" links to `/journal/templates/new`.

### Recent entries

- A row shows icon, template name, up to two insight labels, and a line with the date and the first answer. The whole row links to the entry.
- The date uses `formatDateOnly`. Today it goes through `new Date('YYYY-MM-DD')`, which shows the previous day west of UTC.
- The XP per entry is dropped from the row. The archive (`/journal/entries`) still shows it.

### Empty states

| Case | Shown |
| --- | --- |
| No active template | No recommended card; the existing "No templates yet" box with "Create a template" |
| Only the recommended template | The card, and in the grid only "New template" |
| No entries | The existing "No reflections saved yet" box |

## Components

| File | Change |
| --- | --- |
| `src/components/ui/icon-tile.tsx` | New: the tinted emoji tile, sizes `sm`, `default`, `lg`, hidden from screen readers |
| `src/components/journal/recommended-reflection.tsx` | New: the large card |
| `src/components/journal/journal-section-nav.tsx` | New: the four tiles |
| `src/components/journal/template-picker.tsx` | Tile grid; leaves the recommended template out |
| `src/components/journal/entry-timeline.tsx` | Rows in one card |
| `src/app/(app)/journal/page.tsx` | Composes the parts; queries unchanged |

`TemplatePicker` and `EntryTimeline` are used only on this page.

## Testing

- `recommended-reflection`: link and XP, "Reflect again", fallback description, saved-today line hidden at zero and singular at one.
- `journal-section-nav`: the four links by name and target.
- `template-picker`: recommended template left out, create link last, only the recommended template, no templates.
- `entry-timeline`: the row link, the date in a time zone west of UTC, at most two insight labels, preview fallback, empty state.
- By eye in Trail, light and dark, on a phone width and on desktop.

## Documentation

`docs/features/journal.md` ("Journal home"), `docs/routes.md`, `docs/operations/testing.md`.
