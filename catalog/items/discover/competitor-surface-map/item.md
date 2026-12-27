---
name: competitor-surface-map
description: "Use when you want a lookup table of which rival each screen of yours is compared with and when it was last studied, plus what users can do there, seen or only guessed, and the docs link."
---
# Competitor surface map

One lookup file: for each part of your product, which outside product you compare it with, where its docs are, where your code lives and how old your last look is. Open it before working on a surface, so nobody starts from the wrong rival or a forgotten study. It installs as a new file at `docs/competitor-surface-map.md`; if one exists, add rows to it.

The costly mistake is an old date read as current. Set your own age limit; past it, look again before relying on the row.

## Fill in

- {surface}: a screen, page or flow of your product, by the name your team uses
- {reference product}: the one primary product compared for that surface
- {docs link}: its official public help page for this surface, or "none found"
- {code folder}: the folder that owns the surface in your code
- {teardown date}: the day it was last actually looked at, as YYYY-MM-DD, or "never"
- {teardown file}: where that study is kept, or "none"
- {age limit}: how many days a study stays usable
- {screen name}: optional, one screen worth recording on its own
- {access}: seen signed in, seen on a public page, or inferred
- {shots folder}: where its screenshots are saved
- {first view}: what a user sees and can press when the screen opens
- {first-time flow}: how a new user gets to a first finished task
- {states}: what the screen shows when there is nothing yet or something goes wrong
- {choices}: the settings a user can change there, and any limits on them
- {result}: what the user ends up with and what they can do next
- {take}: what to borrow, as a behaviour and not a look
- {effort}: rough size of building it: small, medium or large
- {leave}: what to reject
- {principle}: the principle of your product that it would break
- {gap}: what you lack
- {target file}: the file of yours that the take or gap would change

## Skeleton

```markdown
# Competitor surface map
Look again after {age limit} days.

| Surface | Reference product | Docs | Code folder | Last teardown | Study |
|---|---|---|---|---|---|
| {surface} | {reference product} | {docs link} | {code folder} | {teardown date} | {teardown file} |

## Screen: {screen name} (optional)
Access: {access}
Shots: {shots folder}
First view: {first view}
First-time flow: {first-time flow}
Empty and problem states: {states}
Choices and limits: {choices}
Result and next actions: {result}
Borrow: {take} ({effort}) -> {target file}
Reject: {leave}, because it breaks {principle}
Gap: {gap} -> {target file}
```

## Keeping it honest

- Change the date only after looking at the product again, not after editing the row.
- A behaviour marked inferred stays inferred until someone sees it.
- If signup is blocked, record what public pages show and say so. Do not get round a login or paywall.
- When a code folder moves, fix its row in the same change.
