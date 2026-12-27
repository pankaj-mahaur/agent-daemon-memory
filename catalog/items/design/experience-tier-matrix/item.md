---
name: experience-tier-matrix
description: "Use when a fancy site with 3D, video or scroll animation must still work on cheap phones, old laptops, with motion turned off or without JavaScript. A fill-in table of fallbacks and checks."
---
# Experience tiers

Decide before building what every visitor gets, so that nobody meets a blank or broken page because an effect could not run. Keep the file with the project; if one exists, update it.

## Fill in

- {page} and {effects}: each effect by name.
- {content}: headings, text, links and primary action that every tier has. It lives in the HTML; effects only add to it.
- Per tier: {gate} (the exact test), {shown}, {replacement} per effect (poster, static layout, simple fade, nothing), {never-loaded}, {budget}, {force} (how to trigger the tier in testing), {result}.
- Gates test capability, not user agent: media queries for width, pointer, hover and motion preference; a real attempt to create a WebGL context. Width alone misplaces touch laptops and narrow desktop windows.
- Precedence when several apply: no JavaScript, reduced motion, no GPU, phone, full. One place in code resolves the tier and everything else asks it.
- A tier that wins must also hold for the conditions below it: the reduced-motion tier works without a GPU and on a phone (static image or layout, no graphics context, phone-size assets). Otherwise give each combination its own row.
- React to preference changes and to a lost graphics context, and let the "ready" signal resolve in every tier so waiting code cannot hang.
- {n}: the caps for the full tier.
- Start at the simplest tier and upgrade; fetch heavy libraries only after the gate passes.

## Skeleton

```markdown
# {page}: experience tiers
Content in every tier: {content}
Effects: {effects}

| Tier | Gate | Shown | Replaces each effect | Never loaded | Budget | Force it | Result |
|---|---|---|---|---|---|---|---|
| no JavaScript | scripts off | {shown} | {replacement} | all | {budget} | {force} | {result} |
| reduced motion | {gate} | {shown} | {replacement} | {never-loaded} | {budget} | {force} | {result} |
| no GPU or WebGL | {gate} | {shown} | {replacement} | {never-loaded} | {budget} | {force} | {result} |
| phone, coarse pointer | {gate} | {shown} | {replacement} | {never-loaded} | {budget} | {force} | {result} |
| full | {gate} | {shown} | none | none | {budget} | {force} | {result} |
```

Add a data-saver or low-memory row only if the page can act on it.

```markdown
## Full tier limits
Scroll triggers, max: {n} | Graphics contexts, max: {n}
Pause rendering when: off screen, tab hidden
Dispose on removal: geometry, textures, renderer

## Rules checked
[ ] Motion that starts by itself, lasts over 5 s beside other content: can pause, stop or hide (WCAG 2.2.2)
[ ] Reduced motion: no parallax or large movement
[ ] Reveals use opacity and transform; visibility hidden drops links from the tab order
[ ] Split text keeps one readable copy; the pieces are hidden from assistive technology
[ ] Hidden start state is set by script, so content shows if the script fails
[ ] Poster is lighter than the effect's first load
[ ] No tier can sit on a loader forever
```

Force every tier once and take a screenshot. Write "not checked" for any you did not.
