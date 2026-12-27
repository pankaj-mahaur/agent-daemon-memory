---
name: e2e-playwright-kit
description: "Use when writing or fixing Playwright end-to-end tests: flaky or CI-only failures, locators, waiting, reusing sign-in, traces and the pipeline job."
---
# Playwright end-to-end kit

Keep end-to-end tests few and on the journeys that must not break. Push detail to unit and component tests. Examples are TypeScript; check option names against your installed version.

## Layout and objects

- Group specs by feature; keep fixtures and page objects in their own folders.
- A page object holds locators and user actions. Assertions mostly stay in the test.
- Skip the object for a page one test uses once.

## Locators

In order: role with accessible name, label, placeholder or text, then test id.

- Narrow inside a container with `filter` rather than picking with `nth`.
- CSS classes and long XPath break on restyling.

## Waiting

Actions wait for the element to be ready. `expect` on a locator retries. Never sleep.

```ts
const saved = page.waitForResponse(r => r.url().includes('/orders') && r.ok());
await page.getByRole('button', { name: 'Save' }).click();
await saved;
await expect(page.getByRole('status')).toHaveText('Saved');
```

- Start waiting for a response before the click that causes it.
- `expect(await locator.isVisible()).toBe(true)` reads once and does not retry. Use `await expect(locator).toBeVisible()`.
- The documentation discourages the `networkidle` load state. Wait for something the user can see.

## Config

```ts
import { defineConfig } from '@playwright/test';

const inCI = Boolean(process.env.CI);
const external = process.env.BASE_URL;
const baseURL = external ?? '{local_app_url}';

export default defineConfig({
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  // a focused test fails the pipeline
  forbidOnly: inCI,
  retries: inCI ? 2 : 0,
  // lower this on a small runner
  workers: inCI ? 1 : undefined,
  fullyParallel: true,
  // local server only when no BASE_URL is given
  webServer: external ? undefined : { url: baseURL, command: 'npm run start', reuseExistingServer: !inCI },
});
```

Replace `{local_app_url}` with the address your start command serves. With no retries locally, `on-first-retry` records nothing there; pass `--trace on` while debugging. Add `screenshot: 'only-on-failure'` if you want pictures. Start with Chromium; add browsers your users need.

## Sign-in reuse

- A `setup` project signs in once and saves `storageState` to a file; other projects list it in `dependencies` and load that file.
- Git-ignore the file: it holds a live session.
- Tests that change account data need one account per parallel worker (key it on `test.info().parallelIndex`).
- Session storage is not saved. IndexedDB is saved only with `indexedDB: true`.
- Signed-out specs set an empty state: `test.use({ storageState: { cookies: [], origins: [] } })`.
- Keep one test that signs in through the real form, even if setup uses the API.

## Test data

- Each test creates what it needs through the API, with unique values, and cleans up.
- No test depends on another's leftovers or on run order.
- Stub third-party services with `page.route` and `route.fulfill`.
- Never run payments or destructive journeys against production; use a test environment and skip them elsewhere.

## Flaky tests

Reproduce before editing:

```text
npx playwright test path/to/spec --repeat-each=10 --workers=4
```

Then open the trace and name the cause:

| Sign | Likely cause |
|---|---|
| fails only with many workers | shared account or data |
| click lands but nothing happens | page not yet interactive, or animation |
| passes alone, fails in the suite | order or leftover state |
| fails only in CI | slower machine, locale, time zone, missing env |

Fix the cause. If you cannot yet, mark it `test.fixme` with an issue link and owner, and keep the count visible. A pass on retry is still flaky: record it, or fail the run with `--fail-on-flaky-tests`. Looser assertions and more retries only hide it.

## CI job

1. Check out, set up the runtime, clean install.
2. Install only the browsers you run, for example `npx playwright install chromium --with-deps`.
3. Run the tests.
4. Upload the report and traces even when tests fail, with short retention.
5. When slow, split with `--shard=1/3` and friends, use the `blob` reporter and join with `npx playwright merge-reports`.

Traces and reports can hold tokens and personal data. Restrict who can download them.

## Report

Give totals of passed, failed, flaky and skipped. For each failure: file, error, artifact path, suggested fix.
