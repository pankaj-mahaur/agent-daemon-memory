---
name: backend-api-testing-kit
description: "Use when writing HTTP API tests for a backend in Node, Go, Rust with Actix Web or Java with Spring MVC: in-process requests, free ports, real databases, mocks at the edges and contract tests."
---
# Backend API testing kit

Use the runner and helpers the project has. This kit covers what is specific to testing an HTTP API.

## What to fake

- Fake what the service does not control: third-party calls, the clock, randomness.
- Keep the database real when the test depends on its behaviour: constraints, transactions, query semantics, migrations. An in-memory stand-in passes queries the real engine rejects.
- Per route, assert the status, the body and the stored effect. Add one unauthenticated, one wrong-user and one invalid-input case. A wrong-user test that checks only the status misses a write that happened anyway: read the row back.

## Real database

- Testcontainers starts a throwaway database in Docker (libraries for Node, Go, Rust and Java). CI needs a container runtime.
- Read the host and mapped port from the container; never hard-code them.
- Use a wait strategy (modules ship one), not a sleep.
- Pin the image to the major version production runs.
- Run the real migrations once per container, then isolate tests by their own rows or a fresh schema. Rolling back a test transaction does not cover code that commits on another connection.

## Node

Export the app without listening, and start it inside the test on port 0 so parallel files do not collide.

```js
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import test from 'node:test';
import { handler } from '../src/app.js';

test('unknown id is 404', async (t) => {
  const server = createServer(handler).listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  const [res] = await once(get({ port, path: '/items/nope' }), 'response');
  res.resume();
  assert.equal(res.statusCode, 404);
});
```

- Run with `node --test`.
- Fake time with `t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })`, then `tick()`. The mocked date starts at 0 unless you pass `now`. A timer function destructured from `node:timers` is not mocked.
- `t.mock` is restored when the test ends; the top-level `mock` needs `mock.reset()`.

## Go

- Handler alone: `httptest.NewRequest` plus `httptest.NewRecorder`, then read `rec.Result()` after the handler returns.
- Router, middleware and a real client: `httptest.NewServer(router)`, `defer srv.Close()`, call through `srv.Client()`.
- `NewRequest` panics on a bad method or URL, so keep it to fixed test inputs.
- A test that calls one handler directly skips the middleware, including auth. Test auth through the router.

## Rust, Actix Web

- Build the service with `test::init_service(App::new()...)`, make requests with `test::TestRequest`, send with `test::call_service`, and mark tests `#[actix_web::test]`.
- Register routes and app data through the same function production uses, or the test proves a different app.
- Files in `tests/` can use only a library crate. With everything in `main.rs`, move the app setup to `lib.rs` first.

## Java, Spring MVC

MockMvc runs Spring's request handling with mock request and response objects and no server.

- Spring Boot: `@SpringBootTest` with `@AutoConfigureMockMvc`, then autowire `MockMvc`.
- Plain Spring: `MockMvcBuilders.webAppContextSetup(context)` for your configuration, or `standaloneSetup(controller)` for one controller.
- Send and assert: `mockMvc.perform(get("/items/42")).andExpect(status().isNotFound())`.
- A manual setup must add the security filters, with `.apply(springSecurity())` from Spring Security's test support (it needs the application context's filter chain), or its 401 and 403 tests prove nothing.

- Redirects and forwards are recorded, not followed.
- Container error pages, including Spring Boot's `/error`, are not invoked.
- In a manual setup, a filter runs only if you add it.
- Cover those with a few tests against a started server (`@SpringBootTest` with a port).

## Contract tests

Use Pact when another team or a separately released client depends on the API.

1. The consumer's tests run against a Pact mock and record the requests and responses it relies on.
2. The provider replays that file against the real service in its own CI.
3. Match on type and shape, not exact values, unless the value is the contract.

A consumer file the provider never verifies protects nothing. One repository that releases both sides together usually needs only API tests.
