---
name: aso-audit
description: "Use when auditing an app's store listing on Apple or Google: poor store search visibility, views that do not become installs, or comparing it with competitor listings."
argument-hint: "[listing address or app name] [market]"
---
# App store listing audit

Score what a visitor and the store's search can see, allow for how well known the app is, and hand back exact replacement text.

## When to use

- A listing needs a review before or after a release.
- The app does not show up in store search, or is viewed and not installed.
- You want it compared with similar apps.

## Not for

- A website's web search audit.
- Planning a launch.
- A wider profile of a competing company: <<item:competitor-profile>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | brief |
| roles | none |
| gate | plan |
| isolation | none |

1. Read any product or marketing notes in the project. Ask only for what is missing: listing address, whether the app is the user's, goal, market and language, competitors, and for Apple the keyword field (invisible from outside).
2. Identify the store from the address. Given only a name, search the store and confirm the match. State which markets you will audit; audit each store separately.
3. Record every field: name, subtitle or short description, long description, promotional text, category, screenshots with order and captions, video, rating and count, recent reviews and replies, price and purchases, developer, last update, release notes, content rating, languages, events. On Google add feature graphic, download range and data safety.
4. A text fetch misses images and script-rendered parts. Take a full-page browser screenshot or ask for one. Mark anything you still cannot see as not assessed.
5. Before scoring, decide how well known the app is, as the criteria file says. For a large app, first ask whether an odd choice is deliberate and backed by data you lack.
6. Score each area with the levels in the criteria file. Mark any you cannot see as not assessed and say why.
7. If asked, score 2 or 3 competitors the user picks or accepts, the same way. Terms they target are read from visible text, not rank data.
8. Write the report from the skeleton. Count characters with a tool, not by eye. Every proposed line must be true and within its limit.

| File | Read when: |
|---|---|
| references/store-specs-apple.md | the listing is on Apple |
| references/store-specs-google.md | the listing is on Google |
| references/aso-scoring-criteria.md | you score the listing |
| references/aso-report.md | you write the report |

## Stops

- The address or name matches more than one app: ask which.
- The listing cannot be fetched or shown: ask for screenshots rather than guess.
- A store limit looks different from the dated file: trust the store's current page and flag the file as stale.

## Done means

- Each scored area quotes current text or describes the asset seen.
- Each text fix gives the new wording and its character count.
- Fixes are ordered by impact against effort, and gaps are listed.
- Reusable lessons are offered at wrap-up.

## Failure modes

- Judging a household name like an unknown app, or the reverse.
- Advising keyword stuffing.
- Treating a partial fetch as the whole listing.
- Promising a ranking or a conversion lift. Suggest a store experiment instead.
