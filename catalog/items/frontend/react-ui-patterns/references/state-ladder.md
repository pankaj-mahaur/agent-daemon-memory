# State placement

Read when: you cannot decide between local state, the URL, context and a store.

## Questions, in order

| Question | If yes |
|---|---|
| Can it be computed from props or other state? | Compute it; store nothing |
| Does it come from the server? | Query cache |
| Should a reload or a shared link keep it? | URL |
| Does only one component read it? | Local state |
| Do a few close siblings read it? | Lift to their parent |
| Does a subtree read it, with rare changes? | Context |
| Do distant parts read it, with frequent changes? | External store |

## Context cost

Every consumer re-renders when the value changes. Split contexts by how often they change, and keep each value stable.
