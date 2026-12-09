# Smoke tests

Does it start at all? Build, boot, hit a health check and one to three critical paths, in seconds. Shared rules: `_core.md`.

## When

- Build config, bundler, dependency, lockfile, environment or entry-point changes.
- After a large refactor or a framework upgrade, before deeper tests.
- When unit tests pass but you never ran the real program.

## Skip when

- A small logic change already covered by unit and functional tests, and nothing about startup changed.
- Booting needs a shared or production service or credentials (scaffold it, hand it over).

## Steps

1. Build the way the repo builds (`npm run build`, `python -m build`, `go build ./...`, `cargo build`).
2. Start the real entry point as a child process with a random port and local settings only.
3. Wait for a ready signal (a log line, a port), never a fixed sleep; time-box it (10–30 s).
4. Hit the health route and one to three critical paths; assert on status and content.
5. Stop the process in teardown.
6. Tools: the repo's runner plus built-ins (`node:child_process` + `fetch`, built in; run here); Python `subprocess` + `urllib`; Go `os/exec` + `net/http`. CLIs: run `--help` and one real command.

## Trust check

- Break startup on purpose (bad config value, throw in the entry point): the smoke test must fail fast with a clear message, not hang.

## Exit criteria

- Build exits 0; the process reaches ready within the time box; every checked route answers as expected; the process stops cleanly.

## Evidence to report

Build command and exit code, start command, time to ready, each route checked and its status, the startup break you tried.

## Anti-patterns

- Calling it smoke-tested because the unit tests passed.
- Fixed `sleep 5` before the request.
- Pointing the smoke test at a shared environment or production.
- Leaving the process running after the test.

## Scaffold

**Ran:** `node --test smoke.test.mjs` (Node 26, temp folder)
**Result:** 1 passed (boot, `/health` 200 `{ ok: true }`)
**Trust check:** a throw added at the top of `server.mjs`: 1 failed with "exited early with 1"

```js
// server.mjs
import http from "node:http";
const server = http.createServer((req, res) => {
  if (req.url === "/health") return res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
  res.writeHead(404).end();
});
server.listen(Number(process.env.PORT ?? 3000), "127.0.0.1", () => console.log(`listening on ${server.address().port}`));

// smoke.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

test("smoke: the server boots and answers /health within 10 s", { timeout: 10_000 }, async (t) => {
  const child = spawn(process.execPath, ["server.mjs"], { env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => child.kill());
  const port = await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => {
      const m = /listening on (\d+)/.exec(String(d));
      if (m) resolve(Number(m[1]));
    });
    child.once("exit", (code) => reject(new Error(`exited early with ${code}`)));
  });
  const r = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
});
```
