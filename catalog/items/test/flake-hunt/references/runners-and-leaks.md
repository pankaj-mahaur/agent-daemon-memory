# Runner flags, leaks and retries

Read when: you need the repeat or order option of a test runner, the leaked state is not yet found, or a retry or quarantine is proposed.

## Runner options

| Runner | Repeat | Order | Workers |
|---|---|---|---|
| pytest | loop in the shell, or `--count=20` (pytest-repeat) | pytest-randomly; replay with `--randomly-seed=<n>` | `-n <count>` (pytest-xdist) |
| Go | `-count=20` | `-shuffle=on` | `-p`, `-parallel` |
| Jest | loop in the shell | `--randomize` | `--runInBand` |
| Vitest | loop in the shell | `--sequence.shuffle` | |
| Playwright | `--repeat-each=20` | | `--workers=1` |
| Django | loop in the shell | `--shuffle`, `--reverse` | `--parallel` |

The three pytest extras are plugins and work only if installed.

## Leaks

| Leak | Sign | Fix |
|---|---|---|
| Order | Needs data another test made | Each test creates what it needs |
| Shared state | Globals, caches, singletons, mocks, variables | Reset before, restore after, also on failure |
| Time | Real clock, time zone, date boundary | Inject or fake the clock |
| Async | Fixed sleep, assert before work ends | Await the condition: element, response, state |
| Randomness | Random data decides an assert; time-based ids collide | Fixed inputs or a recorded seed |
| Network | Calls a real service | Stub at the boundary, reset after each test |
| Database | Leftover rows | Roll back a transaction or use one database per worker; truncate only a disposable test database |
| Files | Shared path | New temp folder per test, removed in a finally or after hook |
| Ports | Fixed number | Bind port 0 and read the assigned one |
| Real user state | Touches home or tool settings | Temp locations, plus a guard that fails the run if real files change |

## Keep test folders out of the project

- Put what a test writes under a new system temp folder, outside any version-controlled tree. If the program lets you choose where it keeps data, choose that folder.
- Changing an environment variable may not move the home folder, because some code asks the operating system. Where you own that code, let the test pass the folder in.
- Give a child process a working folder of its own, separate from the folder that holds its data.
- Tools that search upward for a project folder can pick up stray files left at a repository root.

## Retries and quarantine

- A pass on retry proves flakiness. Record it and count retried passes; it is not a pass.
- Do not raise a timeout or add a sleep to hide a race.
- Quarantine only after trying to reproduce. Each entry has a named owner, an issue link and an expiry date, and still runs in a separate non-blocking job.
- A test that cannot be stabilised is rewritten at a lower level or deleted, and you say so.
- In a browser app that keeps polling, waiting for a quiet network never ends. Wait for what the user sees.
