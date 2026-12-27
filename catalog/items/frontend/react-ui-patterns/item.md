---
name: react-ui-patterns
description: "Use when React UI code raises a how-to: where state or a useEffect goes, laggy typing or re-renders, too many props, forms, menus and dialogs, rows that mix up, or searching a list as you type."
---
# React UI decision rules

Read when: you are structuring components, state, rendering cost or forms. Follow the libraries the project already has. The ladder applies to other component frameworks too.

## Composition

- Start with plain props. When booleans and render switches pile up, take children or slots.
- Use compound parts (a parent sharing state with named children, as in tabs or a menu) when callers arrange cooperating pieces. Not for a single caller.
- Use a render prop only when the caller must render from internal data and a hook cannot do it.
- Extract a custom hook when stateful logic appears a second time or hides the render. A hook shares logic, not state.
- For async data, use the framework's loader or a data library. A hand-written effect must handle stale responses, unmount, errors and loading.

## Where state lives

Climb one rung only when forced. See references/state-ladder.md.

1. Derive during render; store nothing you can compute.
2. Local state.
3. The nearest common parent.
4. The URL, for what should survive reload or be shared: filters, tab, page.
5. Context with a reducer, for related transitions that change rarely.
6. An external store, for frequent updates read by distant parts.

Server data is a cache, not app state.

## Rendering cost

- Measure with the profiler before changing anything.
- Then, in order: move state down, pass content as children, memoize with stable references.
- If a compiler memoizes for you, skip the manual kind.
- Split code by route and by heavy widget (editor, chart, map), with a fallback of the same size.
- Virtualize long lists once they are measurably slow, often at a few hundred rows. It costs in-page find, row counts for screen readers and easy variable heights; pagination may suit better.

## Effects, keys, errors

- Effects synchronise with things outside React. A response to a user action belongs in the event handler.
- Key rows by a stable id, never the index, if rows can move.
- Put error boundaries around routes and independent widgets, with a retry. They do not catch errors in event handlers or async code.

## Forms, menus, dialogs

- Control an input when the UI reacts to each keystroke; for large forms use uncontrolled inputs or a form library.
- Validate on blur or submit, and on change only after a field has an error. Keep the server check.
- Use a tested primitive for menus and dialogs. If you must hand-build: arrows move, Escape closes, focus moves in, stays in a modal and returns to the trigger.

## List search

For instant search over items already on the client, see references/list-search.md.

## Traps

- Reaching for global state or memo first.
- Copying props or server data into state, then syncing it with effects.
- A context value object recreated on every render: all consumers re-render.
- Lazy loading something needed at first paint.
