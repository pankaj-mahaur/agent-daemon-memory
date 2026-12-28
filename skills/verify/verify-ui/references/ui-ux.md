# Visual regression (screenshots against baselines)

Shared rules: [_core](../../verify-tests/references/_core.md) (trust checks, exit codes) and [_evidence](../../verify-tests/references/_evidence.md) (evidence format). Component tests live in verify-tests.

## When
- Layout, style, theme, spacing, font, icon or responsive change.
- A shared component or design token changed, so pages you did not touch may move.

## Skip when
- No pixels can move (backend, copy in logs, test-only).
- The repo has no baselines and the human does not want them yet: note it, do not invent a baseline set silently.

## Steps
1. Repo config first: `playwright.config.*` with `toHaveScreenshot`, `backstop.json`, or a `test:visual` script. Use the one that exists.
2. Playwright (VERIFIED): `await expect(page).toHaveScreenshot("name.png", { maxDiffPixelRatio: 0.001 })`, run `npx playwright test`. Baselines live next to the spec in `*-snapshots/`.
3. BackstopJS (VERIFIED): config in `backstop.json`; `npx backstopjs reference` makes baselines and overwrites any that exist, so run it only for a first setup the user asked for; `npx backstopjs test` compares, `npx backstopjs approve` accepts. Other flags: probe `--help`.
4. Fix fonts, viewport, timezone and animations (`animations: "disabled"`), and mask dynamic parts (dates, avatars) so diffs are real.
5. On a diff, open the diff image and decide: intended or a bug.

- Tool absent from the repo: report "not run: tool absent" and go on; never add a dependency or config on your own. Use `npx` only for tools already in the lockfile; any download (a first-time `npx` fetch, `npx playwright install`, browsers) is skipped and reported, unless the user already asked for it. Any new suppression, ignore or baseline update goes in the report for the user's approval.

## Trust check
- Move one element a few pixels or change one colour, run, see the diff exceed the threshold, restore.
- Threshold: keep it small (for example 0.1 % of pixels). A threshold that hides a 4 px shift hides real bugs.

## Exit criteria
- No unexpected diffs, or every diff is listed in the report with its image.
- New baselines are left for a human to accept: list them in the report and go on.

## Evidence to report
- Diff image paths (`test-results/**/*-diff.png` or `backstop_data/bitmaps_test/`), changed-pixel count and ratio per shot, the threshold, any baseline left for a human to accept.

## Anti-patterns
- Blind baseline updates (`--update-snapshots`, `backstop approve`) to make red go green. Leave the old baseline, report the diff and go on.
- Running `backstopjs reference` on an existing set: it overwrites every baseline. Only for the first setup, with a human's OK.
- Loose thresholds that pass anything.
- Screenshots taken before fonts or data load; sleep-based waits instead of waiting for a stable element.
- Only one viewport when the change is responsive.

## Scaffold

A pixel diff over raw RGBA buffers with a 0.1 % threshold; the script never rewrites a baseline.

**Ran:** `node visual-diff.mjs 10` (Node 26, temp folder, no packages)
**Result:** `{"changedPixels":0,"ratio":0}`, exit 0
**Trust check:** moved the button 4 px (`node visual-diff.mjs 14`) → 80 changed pixels, ratio 0.016, exit 1

```js
// Pixel diff on raw RGBA buffers; fails when changed pixels exceed the threshold.
const W = 100, H = 50, THRESHOLD = 0.001; // 0.1 % of pixels
const draw = (buttonX) => {
  const b = Buffer.alloc(W * H * 4, 255);
  for (let y = 20; y < 30; y++) for (let x = buttonX; x < buttonX + 30; x++) b.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 3);
  return b;
};
const baseline = draw(10);
const current = draw(Number(process.argv[2] ?? 10));
let changed = 0;
for (let i = 0; i < baseline.length; i += 4) if (baseline.compare(current, i, i + 4, i, i + 4)) changed++;
const ratio = changed / (W * H);
console.log(JSON.stringify({ changedPixels: changed, ratio, threshold: THRESHOLD }));
process.exit(ratio > THRESHOLD ? 1 : 0);
```

Playwright and BackstopJS runs: not run: tool absent in the test environment.
