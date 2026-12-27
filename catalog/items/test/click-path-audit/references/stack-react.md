# React notes for click path tracing

Read when: the controls under audit live in React components. Checked against react.dev on 2026-12-24.

## State in one handler

- The state value a handler sees is the snapshot from its render. Calling a setter with value plus one three times adds one.
- Passing a function to the setter applies each update to the queued result, so three calls add three.
- Updates are processed after the handler finishes, so reading the state variable right after setting it gives the old value.

## Where to look for conflicts

- Effects run after the render that follows your handler. List every effect whose dependencies include a field the handler writes.
- In a global store such as Zustand or Redux, one action or reducer case may reset fields besides the one in its name. Read its whole body.
- A value captured before an await may be old after it. Read the store again, or use the functional form.
