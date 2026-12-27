# Caching and signals

Read when: you add a cache, a signal or work that depends on a commit.

## Caching

| Level | Fits |
|---|---|
| whole view | the same response for everyone |
| template fragment | one costly block of a page |
| low-level key | a computed value with a clear invalidation |

- Whole-view caching on per-user content can serve one user's page to another. Vary on the header that identifies the user, or do not cache it.
- Cache an evaluated result, such as a list, not a lazy queryset.
- Put ids and a version in the key. Set a timeout and clear on write, after commit.

## Signals

- Use a signal to react to a model you do not own. In your own flow, call a service function: signals hide control flow and are skipped by bulk calls.
- Connect receivers in the app config `ready()` method. A receiver in a module nothing imports never fires, and no error says so.
- A save handler that assumes a related row exists fails for rows created earlier or by bulk paths.
