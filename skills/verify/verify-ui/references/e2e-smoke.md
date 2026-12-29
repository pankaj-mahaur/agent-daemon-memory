# End-to-end smoke (boot + critical paths)

Shared rules: [_core](../../verify-tests/references/_core.md) (trust checks, exit codes) and [_evidence](../../verify-tests/references/_evidence.md) (evidence format). Component tests live in verify-tests.

## When
- Routing, boot, auth, build config, env, or a change on a critical path (sign up, sign in, checkout, main save).
- Before saying any UI is done: one cheap check that the app starts and the page renders.

## Skip when
- Library code with no app to boot (use verify-tests).
- A full e2e suite already ran green on this diff.

## Steps
1. Repo config first: `playwright.config.*` (`webServer` block), `test:e2e`/`start`/`preview` scripts. Boot with the repo's own command.
2. Pick 1–3 critical paths touched by the diff. For each: open, do the main action, assert the visible result.
3. Playwright (VERIFIED): `npx playwright test --project=chromium <smoke spec>`; let `webServer` start and stop the app. Other flags: probe `--help`.
4. Time-box: fail fast if the app does not answer within a fixed limit; always shut the server down.
5. Check the browser console and failed network requests; an error there fails the smoke.

- Tool absent from the repo: report "not run: tool absent" and go on; never add a dependency or config on your own. Use `npx` only for tools already in the lockfile; any download (a first-time `npx` fetch, `npx playwright install`, browsers) is skipped and reported, unless the user already asked for it. Any new suppression, ignore or baseline update goes in the report for the user's approval.

## Trust check
- Break the path (rename the button text, return 500 from the route), run, see red, restore.

## Exit criteria
- The app boots, every chosen path passes, no console errors, server stopped.

## Evidence to report
- Boot command, paths run with pass/fail and status codes, console error count, trace or screenshot path on failure.

## Anti-patterns
- Sleep-based waits for boot; poll a health URL or wait for the page's main role.
- CSS-class selectors.
- Only checking HTTP 200; a blank page also returns 200. Assert a content marker.
- Leaving a server running after the run.

## Scaffold

Boots a server on a free port, hits `/api/health` and `/signup`, checks status and a content marker, shuts down. Waits use a fetch timeout, never a sleep; the server closes in `finally`. Page: see acceptance.md.

**Ran:** `node smoke.mjs page.html` (Node 26, temp folder, no packages)
**Result:** `ok /api/health`, `ok /signup`, exit 0
**Trust check:** renamed the button text → `/signup` still 200 but `FAIL` on the content marker, exit 1

```js
// Boot a server, hit the critical paths, assert status + a content marker, always shut down.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const page = readFileSync(process.argv[2] ?? "page.html", "utf8");
const server = createServer((req, res) => {
  if (req.url === "/signup") return res.writeHead(200, { "content-type": "text/html" }).end(page);
  if (req.url === "/api/health") return res.writeHead(200).end("ok");
  res.writeHead(404).end();
}).listen(0);
let failed = 0;
try {
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [p, marker] of [["/api/health", "ok"], ["/signup", "Create account"]]) {
    const res = await fetch(base + p, { signal: AbortSignal.timeout(5000) });
    const ok = res.status === 200 && (await res.text()).includes(marker);
    if (!ok) failed++;
    console.log(`${ok ? "ok" : "FAIL"} ${p} status=${res.status}`);
  }
} finally {
  server.close();
}
process.exit(failed ? 1 : 0);
```

Browser version with Playwright: not run: tool absent in the test environment.
