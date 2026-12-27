---
name: js-ts-testing-kit
description: "Use when writing or fixing Vitest or Jest tests: config, Testing Library queries, async failures, network mocking with MSW, typed fixtures and coverage."
---
# JavaScript and TypeScript testing kit

Use the runner the project has. For a new one: Vitest where the build is Vite; Node's built-in runner for plain server or library code.

## Config

- Vitest runs in `node` by default. Give component tests a DOM with `jsdom` or `happy-dom`, per project or with a first-line comment `// @vitest-environment jsdom`.
- Vitest `globals` is off by default, so Testing Library cannot clean up by itself. Add this to the setup file:

```ts
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());
```

- For DOM matchers such as `toBeVisible`, install `@testing-library/jest-dom` and add `import '@testing-library/jest-dom/vitest'` to the same file (Jest: `import '@testing-library/jest-dom'`).

- `restoreMocks` restores only spies made with `vi.spyOn`. `mockReset` also clears and resets `vi.fn` mocks before each test.
- Path aliases must match the build config.

## Queries

In order: `ByRole` with name, `ByLabelText`, `ByPlaceholderText`, `ByText`, `ByDisplayValue`, `ByAltText`, `ByTitle`, `ByTestId` last.

| Need | Use |
|---|---|
| must be there now | `getBy` |
| assert it is absent | `queryBy` |
| appears later | `await findBy` (default wait 1000 ms) |

## Events and async

- Prefer `user-event` to `fireEvent`: `const user = userEvent.setup()`, then `await` every call.
- Put one assertion and no side effects inside `waitFor`.
- Wait for removal with `waitForElementToBeRemoved`. No sleeps.
- A warning about updates outside `act` usually means a missing `await`.
- Fake timers can hang user-event. Jest: `userEvent.setup({ advanceTimers: jest.advanceTimersByTime })`. Vitest with React Testing Library: call `vi.useFakeTimers({ shouldAdvanceTime: true })` and also pass `advanceTimers: vi.advanceTimersByTime`. Restore real timers after.

## Render helper

One helper wraps router, theme and data providers. Make a fresh data client for every test, with retries off, or errors time out and cache leaks between tests.

## Network with MSW

Mock at the network edge. Check the installed major version first, because the names differ:

| Version | `http`, `HttpResponse` from | Option for unmatched traffic |
|---|---|---|
| 3 | `msw/http` | `onUnhandledFrame` |
| 2 | `msw` | `onUnhandledRequest` |

Version 1 used `rest` with `res` and `ctx`.

```ts
export const server = setupServer(...handlers); // from 'msw/node'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' })); // v2: onUnhandledRequest
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

The default only warns and lets the request reach the real network. Override per test with `server.use` for errors and empty lists.

Mock only boundaries: network, clock, randomness, paid services. Mocking your own modules ties the test to the wiring.

## Typed fixtures

```ts
function buildUser(over: Partial<User> = {}): User {
  return { id: 'u1', name: 'Test User', role: 'member', ...over };
}
```

- A complete builder lets the compiler catch a new required field; `as User` hides it.
- Use fixed values where order or equality matters; seed generators.
- Never put a real key or password in a fixture.

## Server-rendered frameworks

- Unit runners handle async server components poorly: test the data functions they call, and cover the page end to end.
- Test a route handler by calling it with a `Request` and checking the `Response`.
- Mock the framework's navigation hooks in one place.

## Isolation and coverage

- Fresh state per test. Find order dependence by shuffling (`--sequence.shuffle` in Vitest, `--randomize` in Jest).
- Set thresholds in config so the run fails below them (`coverage.thresholds` in Vitest, `coverageThreshold` in Jest). Start at today's figure and raise it; hold critical logic higher.
- Coverage shows what ran, not what was checked.
- CI does a clean install and runs once, not in watch mode.

## Habits to remove

- Asserting internal state or private calls.
- Large snapshots nobody reads.
- `getBy` right after an async action.
