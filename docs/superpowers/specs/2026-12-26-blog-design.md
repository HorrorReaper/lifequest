# Blog on the marketing site: design

Public articles on self development at `/blog`, written as Markdown files in the repository. The main goal is to be found through Google. Articles are in English, like the rest of the site.

Branch `feat/blog`, off `master`. The look was shown as a mockup on 2026-12-26: an overview with a large latest article and a two-column grid, and an article page with a cover image, images in the text, a call to action and further reading.

## Decisions

- **Files, no database.** An article is `content/blog/<slug>.md`, and a push publishes it. No editor, table or migration.
- **Static pages.** Overview, articles, sitemap and robots file are generated at build time. Nothing reads the files at request time.
- **Mistakes stop the build.** A missing or malformed field names the file and the field.
- **Covers are the share image.** There is no generated title image. An article without a cover uses one drawn default.
- **Own article renderer.** `MarkdownView` is for user content: it lowers headings, marks links `nofollow` and only loads remote images. Articles need the opposite.
- **Out of scope:** comments, search, topic pages, newsletter, RSS, scheduling, other authors, and an editor.

## Article file

```md
---
title: How to do an evening review in five minutes
description: Three questions that close the day and make tomorrow easier to start.
date: 2026-12-26
updated: 2026-12-28
topic: Journaling
cover: cover.jpg
coverAlt: A tent under the moon between dark hills
draft: true
---
```

| Field | Rule |
| --- | --- |
| File name | Lower-case letters, digits and hyphens; it is the address |
| `title`, `description`, `topic` | Required text |
| `date` | Required, `YYYY-MM-DD` |
| `updated` | Optional, not before `date` |
| `cover` | Optional file name in `public/blog/<slug>/`; the file must exist |
| `coverAlt` | Required with `cover` |
| `draft` | Optional; `true` hides the article |

- Images in the text are written `![Alt](photo.jpg "Caption")` and lie in the same folder. The caption is optional. A missing file stops the build.
- **Drafts** show in local development and in Vercel previews (`VERCEL_ENV=preview`), marked "Draft". A production build leaves them out everywhere: overview, address, sitemap and further reading.
- Reading time is the word count divided by 220, rounded up.

## Pages

### `/blog`

- Marketing header and footer, the title "Blog" and one line of introduction.
- The latest article large, all others as cards in two columns (one on phones), newest first.
- Without a published article: "The first article is on its way."

### `/blog/[slug]`

- "All articles" link, topic, title, description, author, date and reading time, cover, text.
- "Updated on ..." when `updated` is set.
- Below the text: the same button as on the landing page (signup or waitlist), counted as `blog` in the landing-page traffic.
- "Keep reading": up to two other articles, same topic first, then the newest.
- An unknown address is a 404.

### Marketing page

- "Blog" in the header and footer, only while there is a published article. Below 901px the header has no links, so phones find it in the footer.
- The section links become `/#how` and so on, so they also work from the blog.

## Search engines

- **Per article:** title, description, canonical address, Open Graph `article` data with the cover, and `BlogPosting` JSON-LD.
- **`/sitemap.xml`:** `/`, `/blog`, every published article with its date, `/privacy` and `/terms`. Published challenges come from the database and are left out for now.
- **`/robots.txt`:** allows everything except `/api/`, and names the sitemap.
- **Address:** `https://uselifequest.com` is a constant (`src/lib/site.ts`), so a preview never names itself as the original.
- **Links in the text:** internal links stay in the tab; external ones open in a new tab without `nofollow`.

## Components

| File | Purpose |
| --- | --- |
| `src/lib/blog.ts` | Reads, checks and sorts articles; server only |
| `src/lib/site.ts` | The site's address |
| `src/components/blog/ArticleBody.tsx` | Markdown to page, images with sizes and captions |
| `src/components/blog/ArticleCard.tsx` | Card, large and normal |
| `src/components/blog/BlogShell.tsx` | Marketing header, footer and fonts around a blog page |
| `src/app/blog/page.tsx`, `src/app/blog/[slug]/page.tsx` | The pages |
| `src/app/sitemap.ts`, `src/app/robots.ts` | For search engines |

New packages: `gray-matter` (reads the block at the top of a file) and `image-size` (image dimensions at build time, so the text does not jump while images load).

## First article

"10 Brutally Honest Journaling Questions That Will Change How You Live", first published on Substack on 2026-05-29. The author supplies the original text, and it stays a draft until approved.

The same text at two addresses competes with itself on Google, and the Substack version is the older one. Decision of the author: the blog gets a revised, longer version, and the Substack post stays as it is. The blog version has its own title, "10 Honest Journaling Questions (With Example Answers)".

## Testing

- `blog.ts`: valid file, every rule in the table, sorting, reading time, drafts per environment, further reading.
- `ArticleBody`: heading levels, internal and external links, image with caption and size, raw HTML dropped.
- Sitemap and robots: published articles in, drafts out.
- Pages: metadata, JSON-LD, empty overview, "Blog" link only with a published article.
- By eye on phone and desktop width.

## Documentation

New `docs/features/blog.md` with a guide to writing an article, plus `docs/routes.md`, `docs/features/landing-traffic.md`, `docs/operations/testing.md` and the index in `docs/README.md` (without its "Last verified" line).
