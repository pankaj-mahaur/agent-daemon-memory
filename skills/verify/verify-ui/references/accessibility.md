# Accessibility (axe, keyboard, Lighthouse)

Shared rules: [_core](../../verify-tests/references/_core.md) (trust checks, exit codes) and [_evidence](../../verify-tests/references/_evidence.md) (evidence format). Component tests live in verify-tests.

## When
- Any markup, form, control, colour, focus, modal, menu or route change.
- A new page or component.

## Skip when
- No rendered output changes (backend, test-only, build tooling).

## Steps
1. Repo config first: `@axe-core/playwright`, `jest-axe`, `lighthouserc.*` or a `test:a11y` script. Reuse them.
2. axe in Playwright [VERIFIED: @axe-core/playwright]: `new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()`; assert `violations` is empty. Scan each changed page and each opened state (modal open, error shown).
3. Keyboard: Tab through the changed area. Every control is reachable, focus is visible, order follows the screen, Escape closes overlays, nothing traps focus. Script it with `page.keyboard.press("Tab")` and assert `toBeFocused()`.
4. Lighthouse CI [VERIFIED: Lighthouse CI]: config `lighthouserc.js`, run `npx lhci autorun` against a local build. Use its accessibility score as a second signal, not the only one.
5. Report what automation cannot see (reading order sense, alt text quality, screen reader wording) as items for a human.

- Tool absent from the repo: report "not run: tool absent" and ask before adding it; never add a dependency or config on your own. Any new suppression, ignore or baseline update goes in the report for the user's approval.

## Trust check
- Remove an `alt`, a `<label>` or a button name, run the scan, see the violation count go up by one, restore.
- Record the count by impact (critical, serious, moderate, minor) before and after the change; it must not grow.

## Exit criteria
- Zero critical and serious axe violations on changed pages and states.
- Keyboard path works for every changed control.
- Manual items listed for a human.

## Evidence
- Violation counts by impact and rule ids, pages and states scanned, the keyboard path tested, Lighthouse score if run.

## Anti-patterns
- Scanning only the first load, not modals, errors or menus.
- Disabling rules to get to zero.
- Claiming "accessible" from an automated scan alone.
- CSS-class selectors in keyboard tests; use roles and labels.

## Scaffold
Run 8 Dec 2026 in a temp dir with Node 26, no packages: a small lint for `lang`, image alt, input labels and button names on the shared page ([acceptance](acceptance.md)). It reported `{"violations":0}` exit 0; with `alt` removed it reported `{"violations":1,"ids":["image-alt"]}` exit 1 (trust check). It is a stand-in, not a replacement for axe.

Trust check run: `sed 's/ alt="Shop logo"//' page.html > broken.html && node a11y-check.mjs broken.html` (exit 1 expected).

```js
// Tiny dependency-free a11y lint: img alt, labelled inputs, named buttons, html lang.
import { readFileSync } from "node:fs";
const html = readFileSync(process.argv[2], "utf8");
const v = [];
if (!/<html[^>]*\blang="[^"]+"/.test(html)) v.push("html-has-lang");
for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\balt="/.test(m[0])) v.push("image-alt");
for (const m of html.matchAll(/<input\b[^>]*\bid="([^"]+)"[^>]*>/g))
  if (!new RegExp(`<label[^>]*for="${m[1]}"`).test(html)) v.push(`label:${m[1]}`);
for (const m of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g))
  if (!m[1].trim()) v.push("button-name");
console.log(JSON.stringify({ violations: v.length, ids: v }));
process.exit(v.length ? 1 : 0);
```

axe version (not run: tool absent in the test environment):

```js
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("signup has no a11y violations", async ({ page }) => {
  await page.goto("/signup");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations).toEqual([]);
});
```
