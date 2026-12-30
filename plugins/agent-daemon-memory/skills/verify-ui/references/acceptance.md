# Acceptance checks (criteria as given/when/then)

Shared rules: [_core](../../verify-tests/references/_core.md) (trust checks, exit codes) and [_evidence](../../verify-tests/references/_evidence.md) (evidence format). Component tests live in verify-tests.

## When
- A change adds or alters behaviour a user can see or trigger.
- The task, issue or user message states what "done" means, even loosely.

## Skip when
- Pure refactor with no user-visible change (run the existing suite instead).
- Style-only change with no behaviour (use [ui-ux](ui-ux.md)).

## Steps
1. Repo config first: look for `playwright.config.*`, `cucumber.*`, `*.feature` files, and `test:e2e`/`test:acceptance` scripts in `package.json`. Reuse their folders and helpers.
2. Write the criteria table before code or tests: one row per criterion, columns `id | given | when | then | check | result`. Include at least one failure row (bad input, empty state, server error).
3. Turn each row into one test. With Playwright (VERIFIED): `npx playwright test <file>`; select with `getByRole`, `getByLabel`, `getByTestId`; assert with web-first `expect(locator).toBeVisible()`. With a BDD runner already in the repo, one scenario per row. Unknown runner flags: probe `--help`.
4. Run only the new or touched specs first, then the repo's full e2e script.
5. Fill the result column from the real run, not from reading the code.

- Tool absent from the repo: report "not run: tool absent" and go on; never add a dependency or config on your own. Use `npx` only for tools already in the lockfile; any download (a first-time `npx` fetch, `npx playwright install`, browsers) is skipped and reported, unless the user already asked for it. Any new suppression, ignore or baseline update goes in the report for the user's approval.

## Trust check
- For each row, remove or break the behaviour (comment out the handler, drop the attribute), run the check, see it go red, restore. A row that stays green is not checking anything.
- Count assertions: every test must assert on the `then`, not only on navigation.

## Exit criteria
- Every row has a check and a `pass` from a real run.
- Each check went red once when its behaviour was removed.
- At least one failure-path row passes.

## Evidence to report
- The criteria table with results.
- Command and exit code of the run; trace or screenshot path on failure (`test-results/` for Playwright).

## Anti-patterns
- Writing criteria after the tests, so they describe the code instead of the need.
- Only the happy path.
- `waitForTimeout`/sleep-based waits; wait for a role, text or response instead.
- CSS-class or deep XPath selectors that break on a restyle.
- Marking a row pass because the code "looks right".

## Scaffold

Run 8 Dec 2026 in a temp dir with Node 26, no packages: a static page (`novalidate`, so its own submit handler shows the alert) plus a node script that turns the table into checks; AC3 runs the page's handler against a tiny stand-in DOM.

**Ran:** `node acceptance-check.mjs page.html` (Node 26, temp folder, `page.html` below)
**Result:** four rows `pass`, exit 0
**Trust check:** removed the handler line `document.getElementById("error").hidden = false;` → AC3 `FAIL`, exit 1; removing `required` turns AC2 red the same way

```html
<!doctype html>
<html lang="en">
<head><title>Sign up</title></head>
<body>
  <main>
    <h1>Sign up</h1>
    <img src="logo.png" alt="Shop logo">
    <form id="signup" novalidate>
      <label for="email">Email</label>
      <input id="email" name="email" type="email" required>
      <button type="submit" data-testid="submit">Create account</button>
    </form>
    <p role="alert" id="error" data-testid="error" hidden>Enter a valid email</p>
  </main>
  <script>
    document.getElementById("signup").addEventListener("submit", (event) => {
      const email = document.getElementById("email").value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        event.preventDefault();
        document.getElementById("error").hidden = false;
      }
    });
  </script>
</body>
</html>
```

```js
// Criteria table -> checks. Markup rows read the page; AC3 runs the page's own
// submit handler against a tiny stand-in DOM, so removing the handler turns it red.
import { readFileSync } from "node:fs";
import vm from "node:vm";
const html = readFileSync(process.argv[2], "utf8");

function submitWith(value) {
  const els = { email: { value }, error: { hidden: true }, signup: { listeners: {} } };
  els.signup.addEventListener = (type, fn) => (els.signup.listeners[type] = fn);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
  vm.runInNewContext(script, { document: { getElementById: (id) => els[id] } });
  els.signup.listeners.submit?.({ preventDefault() {} });
  return els.error.hidden === false;
}

const rows = [
  { id: "AC1", given: "a visitor on /signup", when: "the page loads", then: "a heading 'Sign up' shows",
    ok: />\s*Sign up\s*<\/h1>/.test(html) },
  { id: "AC2", given: "the form", when: "the user looks for the email field", then: "it is labelled 'Email' and required",
    ok: /<label for="email">Email<\/label>/.test(html) && /id="email"[^>]*required/.test(html) },
  { id: "AC3", given: "a bad email", when: "the user submits", then: "the alert 'Enter a valid email' shows",
    ok: submitWith("not-an-email") && /role="alert"[^>]*>Enter a valid email</.test(html) },
  { id: "AC4", given: "a good email", when: "the user submits", then: "no alert shows",
    ok: !submitWith("a@b.co") },
];
for (const r of rows) console.log(`| ${r.id} | ${r.given} | ${r.when} | ${r.then} | ${r.ok ? "pass" : "FAIL"} |`);
process.exit(rows.every((r) => r.ok) ? 0 : 1);
```

Playwright version of AC3 (not run: tool absent in the test environment):

```js
import { test, expect } from "@playwright/test";
test("AC3 bad email shows an alert", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a valid email");
});
```
