---
name: ui-quality-rules
description: "Use when you want a minimum bar for UI changes written into a project: consistent design tokens, screen sizes, empty, loading and error states, real copy, demo data and safe text."
---
# UI quality rules

## Rule

1. Match a reference by screenshot and layer structure, not by reading code (code hides what renders).
2. Keep the locked design tokens; say when a request breaks them (drift adds up).
3. In a CMS theme, use theme settings before hard-coded CSS (editors can change it).
4. A one-off value within 1px or 2% of a scale step becomes that step; else keep it and comment why (near-misses look like bugs).
5. A repeated colour or magic number becomes a token (one place to change).
6. Check each section at phone, then tablet-height and desktop sizes: short wide screens break too (untested sizes fail unseen).
7. Comment a visual tweak: what, how, why (or it gets undone).
8. No unasked flourish; offer it in one line (unwanted work).
9. From a design hand-off take only the pieces used (unused code lingers).
10. Try touch behaviour on a real phone; print the tunnel command for the user to start (emulators miss touch).
11. Demo data sits behind a temporary switch and is removed after (fake data must not ship).
12. Use real copy; real length shows faults.
13. Settle layout before wiring behaviour (rework is costly).
14. A design audit changes design only: worst first, small commits (reviewable and revertible).
15. Outside or user text is plain text, never raw HTML or auto-detected rich text, unless sanitised (it can run code or load content).
16. Every animation honours reduced motion (motion can make people ill).
17. Translate whole sentences with locale plurals and number formats; never join fragments (word order differs).
18. A component is done once empty, loading, error and long-content states are rendered (those states break layouts).
19. Accessibility floor: every control works by keyboard with visible focus, each form field has a real label, and text meets WCAG 2.2 AA contrast (otherwise people are locked out).

## Why

Most UI defects are silent. Trust the computed style and the rendered page over the build result.

## Exceptions

- A project may switch off any rule by number; record which.
- Throwaway prototypes skip 4, 5, 7 and 12, never 15.
- To install: propose the list as one marked block in the project instruction file; write only once accepted.
