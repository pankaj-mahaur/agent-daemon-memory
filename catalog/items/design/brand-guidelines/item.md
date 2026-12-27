---
name: brand-guidelines
description: "Use when a brand needs a written style guide that design tokens are generated from. A fill-in skeleton for palette with contrast, type with licences, logo, voice, imagery and asset naming."
---
# Brand guidelines skeleton

This document is the source of truth: tokens (data file, CSS variables or theme config) are generated from it and never edited the other way. Look for an existing guide first and extend it. Otherwise save it as `docs/brand-guidelines.md`. Mark an unknown slot "open" and do not invent brand facts.

Before publishing, check:

- Every colour has a role and a measured contrast ratio on the ground it sits on. WCAG 2.2 AA asks 4.5:1 for normal text and 3:1 for large text (24 px, or 18.66 px bold) and for interface parts and graphics.
- Every font has a licence line.
- Tokens were regenerated and match the quick reference table. Keep its row names stable, because a drift check reads them.

## Fill in

- {brand}: brand name
- {promise}: one line a buyer would repeat
- {primary}, {secondary}, {accent}: colour values; a rough split is 60 percent neutral or primary ground, 30 secondary, 10 accent
- {palette rows}: name, value, role (background, surface, text, action, accent, success, warning, error), ground, ratio
- {fonts}: heading and body families with fallbacks, weights, line height, loading and licence
- {scale}: base size and one ratio, for example 16 px and 1.25
- {voice traits}: three or four, each as "this, not that"; voice stays, tone shifts by situation
- {messages}: core message, supporting points and their proof, or a link to the brand profile
- {logo rules}: full, mark, one-colour and reversed variants, clear space, minimum size, allowed grounds, do and don't
- {imagery}: subjects, treatment, what to avoid
- {naming pattern}: lower case with hyphens, such as brand-type-variant-size-version
- {approver}: who approves changes
- {version and date}: of this document

## Skeleton

```markdown
# {brand} brand guidelines
Version: {version and date} | Approver: {approver}
## Quick reference
| Field | Value |
|---|---|
| Name | {brand} |
| Promise | {promise} |
| Primary / secondary / accent | {primary} / {secondary} / {accent} |
| Fonts | {fonts} |
| Voice | {voice traits} |
## Palette
| Name | Value | Role | Ground | Ratio |
|---|---|---|---|---|
{palette rows}
## Type
{fonts}
Scale: {scale}
## Logo
{logo rules}
## Voice and messaging
{messages}
## Imagery
{imagery}
## Asset names
{naming pattern}
```
