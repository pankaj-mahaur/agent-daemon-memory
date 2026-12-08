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
2. Playwright [VERIFIED: Playwright]: `await expect(page).toHaveScreenshot("name.png", { maxDiffPixelRatio: 0.001 })`, run `npx playwright test`. Baselines live next to the spec in `*-snapshots/`.
3. BackstopJS [VERIFIED: BackstopJS]: config in `backstop.json`; `npx backstopjs reference` makes baselines, `npx backstopjs test` compares, `npx backstopjs approve` accepts. Other flags: probe `--help`.
4. Fix fonts, viewport, timezone and animations (`animations: "disabled"`), and mask dynamic parts (dates, avatars) so diffs are real.
5. On a diff, open the diff image and decide: intended or a bug.

- Tool absent from the repo: report "not run: tool absent" and ask before adding it; never add a dependency or config on your own. Any new suppression, ignore or baseline update goes in the report for the user's approval.

## Trust check
- Move one element a few pixels or change one colour, run, see the diff exceed the threshold, restore.
- Threshold: keep it small (for example 0.1 % of pixels). A threshold that hides a 4 px shift hides real bugs.

## Exit criteria
- No unexpected diffs, or every diff was shown to a human who approved it.
- New baselines exist only after that approval.

## Evidence
- Diff image paths (`test-results/**/*-diff.png` or `backstop_data/bitmaps_test/`), changed-pixel count and ratio per shot, the threshold, who approved new baselines.

## Anti-patterns
- Blind baseline updates (`--update-snapshots`, `backstop approve`) to make red go green. Never accept new baselines without a human looking.
- Loose thresholds that pass anything.
- Screenshots taken before fonts or data load; sleep-based waits instead of waiting for a stable element.
- Only one viewport when the change is responsive.

## Scaffold
Run 8 Dec 2026 in a temp dir with Node 26, no packages: a pixel diff over raw RGBA buffers with a 0.1 % threshold. `node visual-diff.mjs 10` (same position) gave 0 changed pixels, exit 0; `node visual-diff.mjs 14` (button moved 4 px) gave 80 changed pixels, ratio 0.016, exit 1 (trust check).

Trust check run: `node visual-diff.mjs 14` (exit 1 expected). No baseline is ever rewritten by the script.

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
