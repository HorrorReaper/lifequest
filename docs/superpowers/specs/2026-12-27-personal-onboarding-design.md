# Personal onboarding

Date: 2026-12-27. Two sub-projects, built one after the other.

## Goal

New accounts should start with something that fits them. Long term, more of the app should adapt to what a user tells it, so the first answer is stored in a way later features can build on.

## Decisions

- The free-text goal is dropped from onboarding. It was the hardest question of the flow and required. Goals can still be created from the dashboard.
- The question is phrased as a wish ("What do you want help with?"), not as a problem.
- Answers are stored, because the app is meant to adapt to them later. They are optional, and can be changed or deleted in Settings.
- Suggestions come from a fixed list per area, not from AI: predictable, free and instant.
- Gender is not asked. The hiker is drawn neutral; hairstyle, hair colour and skin tone let users make it look like themselves.

## Sub-project 1: focus areas and first habits

Behaviour and storage: [Personalization](../../features/personalization.md). The areas were replaced after the first test, and each got a question of its own, so the habits fit what holds someone back and not only the topic. Steps: welcome, name, look, age, focus with one question per area, habits, first step, day one. The reminders step was removed after the second test; Settings offers them.

The flow has to work before the migration is applied, so a failed save of the areas is logged and skipped. Habits are saved before the profile, like the goal was, so a failure can be retried without onboarding being marked complete.

## Sub-project 2: the hiker's looks

Behaviour: [Avatar, Look](../../features/core-app.md#look).

- One screen after the name: skin tone, hairstyle, hair colour, shown on the hiker at once, with a default so it can be skipped. Changeable on the profile, also for existing accounts.
- Hairstyles need art for the side and front views and have to work under every hat, which today replaces the hair.
- Stored inside `equipped_items` next to the gear. A new column was planned, but reading it before the migration ran would have broken every page that loads the avatar; this way no migration is needed.

## Ideas for later (not planned)

- Quests: small starter quests per area; the existing quest ideas are large.
- Order of learning paths and journal templates by area.
- A question about how much time a day someone has, for shorter or longer plans.
- Asking again after some weeks whether the areas still fit.
