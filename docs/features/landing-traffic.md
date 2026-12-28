# Landing-page traffic

Anonymous traffic numbers for the public landing page (`/`): visits, where they came from, on what device, which call to action was clicked and how many visitors went on to join the waitlist. Admins read the numbers on `/admin/tools`, under the Signups card.

There is no third-party tracker, no cookie and nothing in local or session storage, so the landing page needs no consent banner for it.

The privacy policy (`src/app/privacy/page.tsx`, section 7) describes the counting on the landing page, the blog and the prompt pages in plain words for visitors. When its text changes, set the "Last updated" date at the top of that page.

## Trail landing page

The hero in `src/components/marketing/trail/TrailDemo.tsx` uses the homepage headline and both introductory sentences on desktop and mobile. The headline scales with the width of its text column. The route metadata uses the same wording.

`src/app/page.tsx` composes the public Trail page from `src/components/marketing/trail/`. Its frame (colors, headline font, header, footer) is `TrailPage.tsx`, shared with the [blog](./blog.md). The page and dialogs use the light Trail palette even with a dark app preference. `src/app/globals.css` excludes descendants of `data-light-surface` from the dark variant. `DashboardGreeting` in `src/components/dashboard/DashboardGreeting.tsx` accepts a caption for embedded scenes. These show their current stage immediately, use a unique label and pause locally without changing the dashboard preference.

The preview begins directly with the app progress bar. The sample starts with one of two habits done, 1,240 XP and 12 coins. `TrailDemo.tsx` calculates the 12-day habit reward with `src/lib/habit-xp.ts` and reads the Day Pack price from `src/lib/avatar.ts`. Visitors check the walk directly in the demo to earn 12 XP and 3 coins. They can undo the walk until they spend the 15 coins. Equipping the pack keeps the habit checked until the page reloads and reveals the access button inside the demo. This page omits the city from the introduction, roadmap and FAQ.

`TrailDay.tsx` shows Write, Complete and Level up as three consecutive rows, each headed only by its title (no "Step 1/2/3" label) and carries no Next or "View my hiker" links. Each scene can be paused independently. The task pays 5 XP. The level and XP remaining use the same total as the hero.

The Evening Review row in the hero, “Try a reflection” and the journal feature open the same `ReflectionDialog.tsx`. The hero shows the opening question and reward below the Day Pack. After saving, the row opens the summary and the review counts as one of three steps in the landscape alongside the two habits. The six fields and 25 XP in `src/components/marketing/evening-review.ts` are a local snapshot of the system Evening Review. Keep the snapshot in sync when changing the template. The dialog uses the journal field renderer, step progress and validation. The biggest win, tomorrow’s focus and a 1–5 star rating are required. The challenge, learning and energy (1–10) are optional. The draft survives closing. Saving awards XP once and opens a read-only summary. Marked answers appear under Metrics & learnings. The shared text, star and slider controls expose accessible names.

`TrailFeatures.tsx` presents the six product examples from `src/components/marketing/ProductPanels.tsx` with Trail colors and typography. Each feature shows only its title, text and preview, without an icon. The journal counts input types from `src/lib/field-registry.ts`, excluding display-only elements. The planner preview is static and titled “Today”, with no time picker. The daily question has a separate local answer worth 10 XP. Reloading clears all drafts, answers, marks, schedule and rewards. Demo actions have no account writes, network submissions or analytics events.

The heading and preview enter in sequence. Sections below the fold use `src/components/marketing/Reveal.tsx` once as they come into view. `src/components/marketing/StepTrail.tsx` connects the alternating previews with a measured SVG path that fills as visitors scroll. Below 48 rem the Trail page draws short curves in the gaps between stacked steps. Reduced motion shows the complete path immediately. Checking a habit draws the checkmark and lifts the unlocked pack. On equip, `TrailDemo.tsx` measures the thumbnail and the worn pack, then animates the thumbnail to the hiker. Coins and equipment update immediately, including when Web Animations are unavailable or the visitor prefers reduced motion.

`TrailClosingScene.tsx` pairs the walking avatar with the scrolling landscape below the final invitation. It shares the pause button and visibility observer from `src/components/dashboard/SceneMotion.tsx` with the dashboard greeting. Each scene stops off screen and respects reduced motion.

`TrailAccess.tsx` opens the compact variant of `src/components/waitlist/WaitlistModal.tsx` until `NEXT_PUBLIC_IS_MVP=true`. The form sends a real request to `/api/waitlist` with the button location as its source. It skips the waitlist count, keeps unfinished drafts on close and clears the fields after success.

With the flag enabled, the primary links open `/login?mode=signup` and the header also links to `/login`. Privacy and terms use their public routes.

## What is recorded

| Event | Sent by | When |
| --- | --- | --- |
| `pageview` | Browser, `trackLandingPageview` in `src/lib/landing-tracker.ts` | Once when `TrailDemo.tsx` mounts on `/` |
| `cta_click` | Browser, `trackLandingCta` | A click on “Join the waitlist” or “Start for free” in `src/components/marketing/trail/TrailAccess.tsx`. Locations are `nav`, `hero` (after equipping the pack), `closing` `blog` (below a [blog](./blog.md) article) and `prompts` (on the public [prompt pages](./prompt-library.md#for-visitors)). |
| `waitlist_signup` | Server, `src/app/api/waitlist/route.ts` | After a new address is saved; not for a duplicate (409) or a honeypot hit |

Each event row (`landing_events`) holds:

- Client page views and clicks only accept `/`, `/blog`, `/blog/<slug>`, `/prompts` and `/prompts/<topic>` (`TRACKED_PATH` in `src/lib/landing-events.ts`). The blog and the prompt pages send their clicks but no page views, so "visitors" stays the number for `/`, while clicks and signups from them are included in the totals and raise their share. `next.config.ts` redirects `/landing2` to `/` before rendering, keeping any campaign parameters.
- The referrer as a host name only, without `www.`; no path or query. A referrer on the site's own host is dropped.
- `utm_source`, `utm_medium`, `utm_campaign` from the page URL, trimmed, lower-cased, at most 100 characters each.
- The device bucket `mobile`, `tablet`, `desktop` or `other`, derived on the server from Next's `userAgent()`.
- For a click, the CTA name; for a signup, the waitlist form's `source`.
- A visitor hash (see below) and the time.

Not recorded: IP address, user agent string, full referrer URL, screen size, language, location, or anything typed into the page.

## The visitor hash

The route hashes `IP|user agent` with SHA-256 (`requestFingerprint` in `src/lib/landing-events-server.ts`) and sends only that hash to Supabase. `record_landing_event` hashes it again with a random salt that exists for one UTC day; the first event of a new day creates a new salt and deletes the older ones. The stored `visitor_hash` therefore:

- Links one visitor's page view, click and signup within the same UTC day, which is what makes the visit → waitlist funnel possible.
- Cannot be recomputed or linked to another day once that day's salt is gone.

A consequence: "Visitors" are unique per day. Someone who visits on Monday and Tuesday counts twice in a two-day range, and someone who visits on Monday and signs up on Tuesday shows as a Monday visit and a Tuesday signup.

## Opting out and development

`landingTrackingAllowed` in `src/lib/landing-tracker.ts` sends nothing when:

- The browser sends Global Privacy Control or `Do Not Track: 1`.
- The page runs on `localhost`, `127.0.0.1`, `[::1]` or a `*.localhost` host, so local development does not count. A Vercel preview or staging deployment does count, since those share the production database.

## Abuse protection

`POST /api/landing-events` (`src/app/api/landing-events/route.ts`):

- Refuses bodies over 2048 bytes (413) and malformed JSON, unknown events, untracked paths or a malformed CTA name (400). `waitlist_signup` cannot be sent from the browser.
- Drops bots silently with 204: Next's `userAgent().isBot`, a pattern for link previews, headless browsers and command-line clients (`looksLikeBot`), a missing or implausible user agent, and `Sec-Purpose: prefetch`.
- Drops events past 40 per ten minutes per visitor hash, in the instance's memory, also with 204.

Dropped and recorded events get the same 204, so a client cannot tell them apart. A failed insert is logged and still answers 204; the tracker never retries.

## Admin view

`src/components/admin/LandingTraffic.tsx` on `/admin/tools`, using the page's `?range=30|90|365` like the Signups card (`src/components/admin/AdminRangeNav.tsx` is the shared range switch):

- Totals for the range: visitors, page views, CTA clicks with the share of visitors who clicked, waitlist signups with the share of visitors.
- Visitors and page views per UTC day as a line chart, with a table view.
- The funnel Visited → Clicked a CTA → Joined the waitlist, each step as a share of visitors.
- Tabs for referrers, UTM sources, campaigns, devices and CTAs: the eight largest labels and "Other". A missing referrer shows as "Direct / none".

Gap-filling, totals, rates and the breakdown grouping are in `src/lib/landing-analytics.ts`. The numbers come from `admin_landing_daily(p_since)` and `admin_landing_breakdown(p_since)`, which require the trusted admin claim. An allowlist-only admin sees an explanation instead of zeros, and an environment without the migration sees which migration to apply.

## Data and security

Migration: `supabase/migrations/20261110120000_landing_page_traffic.sql`. `landing_events` and `landing_visitor_salts` have RLS enabled and no policies. Events enter only through `record_landing_event`, and admins read only aggregates. See [Data model](../backend/data-model.md), [HTTP API](../backend/api.md) and [Authentication, authorization, and privacy](../backend/auth-security.md#landing-page-traffic).

## Tests

- `src/lib/landing-events.test.ts`: body validation, referrer reduction, bot pattern, device buckets.
- `src/app/api/landing-events/route.test.ts`: status codes, the payload sent to the RPC (no IP or user agent), bot and prefetch drops, the rate limit.
- `src/app/api/waitlist/route.test.ts`: the signup event, none for a duplicate, signup still confirmed when the event fails.
- `src/lib/landing-analytics.test.ts`: series gap-filling, totals, funnel rates, breakdown folding.
- `src/lib/landing-tracker.test.ts`: localhost and Global Privacy Control opt-out.
- `src/components/admin/LandingTraffic.test.tsx`: totals, conversion, range links, unavailable and empty states.
