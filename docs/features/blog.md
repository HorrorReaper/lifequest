# Blog

Public articles on journaling, habits and planning at `/blog`, meant to be found through search engines. Articles are Markdown files in the repository; there is no editor and no database table. Publishing an article is a commit on `master`.

## Writing an article

1. Create `content/blog/<slug>.md`. The file name is the address: `content/blog/evening-review.md` becomes `/blog/evening-review`. Only lower-case letters, digits and hyphens. Do not rename a published file: the old address would then answer 404 and lose its place in search results.
2. Put the images in `public/blog/<slug>/` (jpg, png, webp or avif).
3. Start the file with these fields, then the text:

```markdown
---
title: How to do an evening review in five minutes
description: Three questions that close the day and make tomorrow easier to start.
topic: Journaling
date: 2026-12-26
cover: cover.png
coverAlt: A path through the hills at dusk
draft: true
---

The text starts here.

## A heading

![A notebook next to a cup](notebook.jpg "This becomes the caption.")
```

4. Look at it with `npm run dev`, then remove `draft: true` to publish.

| Field | Required | Meaning |
| --- | --- | --- |
| `title` | yes | Headline, browser tab and search result |
| `description` | yes | One or two sentences under the headline, on the cards and in the search result; about 150 characters fit there |
| `topic` | yes | Label above the headline; "Keep reading" prefers the same topic |
| `date` | yes | Day of publication, `YYYY-MM-DD`. It sorts and labels the article but does not schedule it: a later day is published with the next deployment too |
| `updated` | no | Day of the last real revision, not before `date` |
| `cover` | no | File name of the cover in `public/blog/<slug>/`, best at 1600×900. Without it the article shows `public/blog/default-cover.png` |
| `coverAlt` | with `cover` | What the cover shows |
| `draft` | no | `true` keeps the article off the live site |

The text is GitHub-flavoured Markdown. Headings start at `##`; a `#` is shown as `##` because the title is the page's only `h1`. HTML is dropped. An image names its file only, without a folder, and gets a description in the square brackets. Links to our own pages are written as `/blog/other-article`; `http(s)` links open in a new tab.

For a text that was published elsewhere first, search engines may prefer the older copy. Publish a revised, fuller version here, under a title of its own. Shortening the other one to a teaser with a link helps further but is optional: `honest-journaling-questions.md` is a revised version of a Substack post that stays online in full.

## Drafts

A draft shows in development and in Vercel previews (`VERCEL_ENV=preview`), marked "Draft" and `noindex`. In a production build it has no page, no card, no sitemap entry and no text in the output (`showDrafts` in `src/lib/blog.ts`). Its images are not hidden: everything under `public/` is served to anyone who knows the address, and the repository holds the text.

## How it works

- `src/lib/blog.ts` reads and checks the files while the site is built. A missing or unknown field, an invalid date, a missing image or an empty text stops the build with the file and the reason, for example `content/blog/evening-review.md: "date" needs a day like 2026-12-26`. The live site keeps its last good version.
- `src/app/blog/page.tsx` lists the newest article large and the rest as cards. Without an article it says that the first one is on its way.
- `src/app/blog/[slug]/page.tsx` renders the article, the signup or waitlist button (`TrailAccess`, counted as `blog` in the [landing-page traffic](./landing-traffic.md)) and up to two further articles. All pages are static; an unknown address answers 404 (`dynamicParams = false`).
- `src/components/blog/ArticleBody.tsx` turns the Markdown into the page. It is separate from `MarkdownView`, which is for text users write and marks links `nofollow`.
- Reading time is the word count divided by 220, rounded up.
- `TrailPage` (`src/components/marketing/trail/TrailPage.tsx`) is the shared frame of `/` and the blog. Header (from the desktop width) and footer link to the blog once there is an article to show.

## Search engines

- Each article has its own title, description, canonical address, Open Graph and Twitter image, and `BlogPosting` data for search results.
- `/sitemap.xml` (`src/app/sitemap.ts`) lists `/`, `/privacy`, `/terms`, the [public prompt pages](./prompt-library.md#for-visitors), `/blog` once an article is published, and every published article with its last change. `/robots.txt` (`src/app/robots.ts`) allows everything except `/api/` and names the sitemap.
- Absolute addresses use `SITE_URL` in `src/lib/site.ts` (`https://uselifequest.com`), so a preview deployment never claims to be the original.
- `/`, `/privacy` and `/terms` name their canonical address too (`alternates.canonical` in each page's metadata), so a variant such as `/?ref=...` counts as the same page. Every new public page sets its own. It never goes in `src/app/layout.tsx`: all pages without one would inherit it and name the homepage as their original.
- To have the pages indexed sooner, submit the sitemap once in Google Search Console.
