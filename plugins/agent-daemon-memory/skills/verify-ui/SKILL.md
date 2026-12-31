---
name: verify-ui
description: "UI/component/page/style change, user-visible feature, accessibility, visual change, end-to-end flow, before showing a UI as done. Use after editing markup, components, styles, routes or copy a user sees, and before saying a page, screen or flow is done. Proves it works: acceptance criteria as given/when/then checks, visual regression with human-approved baselines, axe accessibility scans and keyboard checks, a browser smoke of the critical paths, and a usability checklist handed to a human."
when_to_use: "A UI file changed this session and nothing user-facing was checked since; the user says check the page, does it look right, is it accessible, test the flow. Skip for backend-only, docs-only or test-only diffs (use verify-tests)."
disable-model-invocation: true
user-invocable: false
---

# Verify a UI change

Goal: evidence that a real user can see, reach and use the change. A UI is not done because it compiles or because a screenshot looks fine to you.

## Engine first

If the verification engine is installed (`<plugin>/server/verify.mjs` in the Claude Code plugin, where `<plugin>` is the folder this file's `skills/` is in: you read it as `<plugin>/skills/verify-ui/SKILL.md`; `dist/bin/verify.mjs` in the installed npm package), let it detect the repo and run the checks:

```
node "<plugin>/server/verify.mjs" --help   # probe the verbs first
node "<plugin>/server/verify.mjs" run      # plan + run on the current diff
```

The engine runs repo scripts first and writes evidence under its own state folder. Read its summary; do not re-run the same commands by hand. No engine: follow the references below by hand.

## Pick the techniques

| Change | Read |
|---|---|
| New or changed user-visible behaviour | [acceptance](references/acceptance.md) |
| Layout, style, theme, spacing, icons | [ui-ux](references/ui-ux.md) |
| Any markup, form, control, colour or focus change | [accessibility](references/accessibility.md) |
| New flow or changed wording a person must follow | [usability](references/usability.md) |
| Routing, boot, auth, build or anything on a critical path | [e2e-smoke](references/e2e-smoke.md) |
| A single component's logic | component tests live in verify-tests |

Most UI diffs need acceptance + accessibility + e2e-smoke. Add ui-ux when pixels move. Add usability when a person must learn something new.

Shared rules (trust checks, exit codes, evidence format), single source in verify-tests: [../verify-tests/references/_core.md](../verify-tests/references/_core.md) and [../verify-tests/references/_evidence.md](../verify-tests/references/_evidence.md).

## Order

1. Read the repo's own config first: `playwright.config.*`, `backstop.json`, `lighthouserc.*`, `package.json` scripts (`test:e2e`, `test:a11y`, `test:visual`). Use what exists.
2. Write the acceptance table before running anything.
3. Run e2e-smoke (cheap, catches a dead page).
4. Run accessibility, then ui-ux.
5. Run the trust check of each technique: break the behaviour, see red, restore.
6. Write the usability checklist for a human when the flow is new.

## Hard rules

- Never accept new visual baselines without a human looking at the diff images.
- Never claim a usability pass. You produce the checklist; a human runs it.
- No `sleep`/fixed waits. Wait for a role, text or network state.
- Select by role, label or test id, never by CSS class.
- Test at least one failure path (bad input, empty state, error from the server).
- Never add a tool, dependency or config on your own. If a tool is absent, report "not run: tool absent" and go on. Only tools pinned in the repo or images already local; any download (first `npx` fetch, `npx playwright install`, browsers, `docker pull`) is skipped and reported, unless the user already asked for it. See [_core.md](../verify-tests/references/_core.md).
- Any new suppression, ignore rule, disabled axe rule or baseline update in the diff is listed in the report for the user to see.
- A tool you cannot run is reported as "not run: <reason>", never as a pass.

## Report

Close with one block: criteria table (pass/fail per row), axe violation counts by impact, visual diff count and paths, smoke paths run, new suppressions or baseline updates (left for a human to accept), items left for a human.
