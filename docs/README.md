# LifeQuest documentation

This folder is the canonical guide to the current LifeQuest application. It describes the product as it exists in the repository, including public pages, the authenticated journaling MVP, the private admin workspace, Supabase data flows, APIs, security boundaries, tests, and deployment.

Last verified: 2026-07-26 against application commit `edb6610`.

## Start here

- [Product overview](./product-overview.md) — what LifeQuest is, who each surface is for, and the product loop.
- [Getting started](./getting-started.md) — local setup, environment variables, Supabase, and development commands.
- [Architecture](./architecture.md) — application layers, rendering model, state, and important data flows.
- [Routes and navigation](./routes.md) — every page and endpoint, including access requirements.

## Feature documentation

- [Core app and dashboard](./features/core-app.md)
- [Personalization](./features/personalization.md) — what users want help with, and what adapts to it.
- [Journal and insights](./features/journal.md)
- [Notion export](./features/notion-export.md) — admin experiment: labelled wins, ideas and learnings sent to a Notion database.
- [Google Calendar sync](./features/google-calendar-sync.md) — admin experiment: the plan's blocks kept as events in a Google calendar, and Google events shown as fixed time on `/plan`.
- [Today planning, tasks, habits, and routines](./features/planning-tasks-habits.md)
- [Gamification, quests, learning, and city](./features/gamification.md)
- [Self-improvement tools](./features/tools.md)
- [Admin workspace](./features/admin-workspace.md)
- [Landing-page traffic](./features/landing-traffic.md)
- [Prompt library](./features/prompt-library.md) — journaling prompts by topic, in the app and as a teaser on `/prompts`.
- [Blog](./features/blog.md) — public articles from Markdown files, how to write one, sitemap and robots.txt.
- [Push notifications](./features/push-notifications.md)
- [Personal contacts](./features/contacts.md)
- [Workout tracker](./features/workouts.md)
- [Nutrition tracker](./features/nutrition.md)
- [Knowledge system and projects](./features/knowledge-projects.md)
- [JARVIS command center](./features/jarvis.md)

## Backend and security

- [Data model](./backend/data-model.md)
- [HTTP API and external providers](./backend/api.md)
- [Authentication, authorization, and privacy](./backend/auth-security.md)

## Operations and reference

- [Testing and quality checks](./operations/testing.md)
- [Deployment and production](./operations/deployment.md)
- [Production readiness and UX plan](./operations/production-readiness-plan-2026-07-26.md) — evidence-backed audit, priorities, milestones, and release gates.
- [Open work and handover](./operations/open-work-2026-08-04.md) — branch status, applied migrations, and what has not been verified.
- [First-cohort readiness](./operations/first-cohort-readiness.md) — implementation list and verification status for the 2026-10-25 UX test report.

- [Repository map](./reference/repository-map.md)
- [Known constraints and technical debt](./reference/known-limitations.md)
- [Documentation maintenance](./reference/maintenance.md)
- [Contacts management concept](./notes/contacts-management-concept.md) — original design for personal contacts, relationships and important dates.

## Product boundaries

LifeQuest currently contains two intentionally different surfaces:

1. The user-facing journaling MVP: dashboard, daily plan, journal, tasks, habits, quests, learning, settings, and the city.
2. The private LifeQuest Labs admin workspace: product experiments, workouts, nutrition, challenges, Obsidian-like knowledge management, and projects.

Workout and nutrition remain admin-only. Admin route access and trusted Supabase authorization are deliberately separate; see [Authentication and security](./backend/auth-security.md).

## Documentation conventions

- Paths such as `/journal` are browser routes.
- Paths such as `src/lib/tasks.ts` are repository-relative source files.
- “Server” means a Next.js Server Component or route handler.
- “Browser” means a client component using the publishable Supabase client.
- “Trusted admin” means the signed-in user has `app_metadata.role = admin` in the Supabase-issued JWT.
- Dates stored as `YYYY-MM-DD` are date-only values and must not be parsed as UTC midnight.
