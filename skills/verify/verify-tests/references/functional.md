# Functional tests

A whole path across units, from the entry point to the result: an HTTP route, a CLI command, a job, a message handler. Real collaborators inside the process; fakes only at the edges (network, clock, paid services). Shared rules: `_core.md`.

## When

- A route, handler, command or job changed, or the wiring between units changed.
- A bug that only shows when units work together.
- New input validation or error mapping (status codes, exit codes, messages).

## Skip when

- The change is inside one unit and unit tests cover it.
- The path needs a shared or production service; scaffold it and hand it over instead (deploy-stage integration).
- Docs-only diff.

## Steps

1. Find how the repo already drives its entry points in tests (an in-process app instance, a test client, spawning the CLI).
2. Start the app in-process on a random port (`listen(0)`), or call the handler directly.
3. Cover the happy path and each error path the diff touches; assert on status, body and side effects.
4. Close servers and connections in teardown so the run ends.
5. Tools per stack (repo's choice first):
   - JS/TS: `node --test` with `fetch` (built in; run here); supertest, Fastify `inject` (probe at runtime).
   - Python: Flask/Django/FastAPI test clients (probe at runtime).
   - Go: `net/http/httptest` (built in). Java: Spring MockMvc (probe at runtime).

## Trust check

- Break one link in the path (wrong status mapping, skip validation): the test must go red.
- Red then green for a fixed bug.

## Exit criteria

- Every changed endpoint or command has a passing test for success and for each changed failure mode.
- The run exits on its own (no open handles); exit code 0.

## Evidence to report

Command, exit code, counts, which endpoints or commands were covered, which link you broke and the red result.

## Anti-patterns

- Mocking the handler or service you claim to test end to end.
- Asserting only the status code and not the body or side effect.
- Fixed ports and sleeps instead of waiting for "listening".
- Tests that need a running dev server started by hand.
- Writing a response before the result is computed, so an error writes headers twice.

## Scaffold

**Ran:** `node --test functional.test.mjs` (Node 26, temp folder, `price.mjs` from `unit.md`)
**Result:** 1 passed, 0 failed
**Trust check:** loosened the range check in `price.mjs` (`> 100` → `> 1000`): 1 failed (status 200, expected 400)

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { total } from "./price.mjs";

function app() {
  return http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        const { items, discount } = JSON.parse(body);
        const out = JSON.stringify({ total: total(items, discount) });
        res.writeHead(200, { "content-type": "application/json" }).end(out);
      } catch (e) {
        res.writeHead(400).end(JSON.stringify({ error: e.message }));
      }
    });
  });
}

async function post(port, payload) {
  const r = await fetch(`http://127.0.0.1:${port}/total`, { method: "POST", body: payload });
  return { status: r.status, body: await r.json() };
}

test("POST /total runs the whole path", async (t) => {
  const server = app().listen(0, "127.0.0.1");
  t.after(() => { server.closeAllConnections(); server.close(); });
  await new Promise((r) => server.once("listening", r));
  const { port } = server.address();
  assert.deepEqual(await post(port, JSON.stringify({ items: [{ price: 10, qty: 2 }], discount: 50 })), { status: 200, body: { total: 10 } });
  const bad = await post(port, JSON.stringify({ items: [], discount: 500 }));
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /discount/);
});
```
