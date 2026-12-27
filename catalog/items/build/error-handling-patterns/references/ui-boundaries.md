# UI error boundaries

Read when: a user interface must survive a render or action failure.

- Put one boundary around each independent region, with a fallback and a retry action, so one broken panel does not blank the page.
- In React, error boundaries do not catch errors in event handlers, in asynchronous callbacks, during server rendering or in the boundary itself. Errors thrown inside a transition started with `useTransition` are caught. Checked 2026-12-24 at react.dev. For other libraries, check their docs.
- Handle event handler and async errors where they happen.
- Show what the person can do next, not the internal message.
- Keep what the person typed. A failed submit that clears a form costs more than the error.
