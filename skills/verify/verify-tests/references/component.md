# Component tests

One UI component rendered on its own: props and state in, what the user sees and can do out. Shared rules: `_core.md`.

## When

- A component's props, state, rendering, events or accessibility attributes changed.
- A bug in what a component shows or does on click, type or focus.

## Skip when

- Pure styling with no behaviour change (visual regression belongs to the UI skill).
- The change is in a data hook or helper: unit-test it directly.
- No component test setup in the repo and the user hasn't OK'd adding one (say so, offer it).

## Steps

1. Use the repo's setup: test runner, DOM environment (jsdom, happy-dom) and testing library.
2. Render the component with the props under test.
3. Find elements the way a user does: by role, label or visible text. Not by class name or test id unless nothing else fits.
4. Fire the real events (click, type, keyboard) and assert on the visible result.
5. Tools per stack (repo's choice first; all probe `--help` / docs at runtime):
   - React: Testing Library (`@testing-library/react`) with Vitest or Jest.
   - Vue: `@vue/test-utils` or Testing Library. Svelte: Testing Library.
   - Angular: TestBed. Browser-real: Playwright component testing.

## Trust check

- Remove the behaviour (do nothing on click, drop the disabled state): the test must go red.
- Snapshot tests count only if you read the snapshot diff; a snapshot alone is not a trust check.

## Exit criteria

- Each changed behaviour has a test that queries by role or label and asserts the visible result.
- No new snapshots accepted without reading them; exit code 0.

## Evidence to report

Command, exit code, counts, the behaviour you removed and the red result, any snapshot files changed and why.

## Anti-patterns

- Blind `-u` snapshot updates.
- Asserting on internal state or implementation details instead of output.
- Querying by CSS class, so a harmless refactor breaks the test.
- Shallow rendering that mocks the child doing the work.
- Waiting with fixed sleeps instead of the library's find/wait helpers.

## Scaffold

A framework-free component (no new dependency). With React and Testing Library the shape is the same: render, `getByRole("button", { name: "Add item" })`, `fireEvent.click`, assert on `getByRole("status")`.

**Ran:** `node --test component.test.mjs` (Node 26, temp folder)
**Result:** 2 passed, 0 failed
**Trust check:** made `click` ignore the max: 1 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";

function counter({ count = 0, max = 3 } = {}) {
  const disabled = count >= max;
  return {
    html: `<button type="button" aria-label="Add item"${disabled ? " disabled" : ""}>Add</button><p role="status">${count} of ${max}</p>`,
    click: () => (disabled ? counter({ count, max }) : counter({ count: count + 1, max })),
  };
}

const byRole = (html, role) => new RegExp(`<[^>]*role="${role}"[^>]*>([^<]*)<`).exec(html)?.[1];
const button = (html, label) => new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`).exec(html)?.[0];

test("clicking Add updates the status text", () => {
  assert.equal(byRole(counter().click().click().html, "status"), "2 of 3");
});

test("the button disables at the max and further clicks do nothing", () => {
  const c = counter({ count: 3, max: 3 });
  assert.match(button(c.html, "Add item"), /disabled/);
  assert.equal(byRole(c.click().html, "status"), "3 of 3");
});
```
