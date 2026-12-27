---
name: ui-delivery-checklist
description: "Use when you finished a screen, form, filter or panel and want a final check before you show it, ship it or merge it: keyboard, contrast, empty and error states, mobile widths, blockers first."
---
# Before you call UI work done

Read when: you are about to report UI work finished, or review a UI change before merge.

Run top down. Answer each line yes, no, not applicable or not checked. A blocker that failed or was not checked means not done. Fix a failed High line, or name it in the report for the user to accept. Reading code is not a check: open the screen and look at screenshots.

## Blocker: access and safety

- Every control works by keyboard in a sensible order; focus is visible and not hidden under sticky bars.
- Controls and fields have names; images have alt text or are marked decorative; one top heading, levels in order.
- Small text 4.5:1, large text and meaningful shapes 3:1, on the real background, in every theme.
- Targets at least 24 by 24 px (WCAG 2.5.8 has spacing and inline exceptions); about 44 for primary touch actions.
- Nothing is told by colour alone.
- Reduced motion is honoured; automatic motion over 5 seconds beside other content can be paused.
- Money, legal or personal data submissions can be reviewed or undone.

## High: it works

- No horizontal scroll at 320 px; looked at about 375 px and desktop; 200 percent zoom loses nothing.
- Loading, empty, error, partial, offline and permission-denied states exist where they can happen.
- Errors sit by the field, say how to fix it and keep what was typed.
- Buttons disable or show progress during a request.
- Very long text and zero, one and many items hold the layout.
- No console errors; no layout jump when images or fonts load.
- In native apps: targets 48 dp on Android, 44 pt on Apple platforms; text scaled to 200 percent.

## Medium: fits the system

- You read the design system before changing things.
- Colour, spacing, type, radius and shadow come from tokens; a raw value has a written reason.
- Existing components are reused. A native select or date input is replaced only if the system says so, with keyboard support kept.
- One primary action and one focal point per view.
- The new style actually applies: read the computed style. A class can lose silently to CSS layer order or specificity (in Tailwind v4, unlayered CSS beats utilities), and component-scoped styles do not reach injected HTML or child components.
- Replaced images and assets have a new file name or cache key.

## Medium: editable and data screens

- After save, the screen updates from the server answer or refetches; form defaults are reset without overwriting unsaved typing.
- A read-only view has no write path at all, not only a disabled button.
- Logic lives in plain functions with tests, apart from markup.

## Low: finish

- Copy is real and approved; no placeholder or invented numbers.
- Dark theme looks designed, not inverted.
- Nothing unrequested was added; offer extras in one line.

## Report

Name the widths, themes and browsers you opened, list the lines not checked, and say plainly if no browser was opened.

```print
https://www.w3.org/TR/WCAG22/
```
