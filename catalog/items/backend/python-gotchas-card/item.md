---
name: python-gotchas-card
description: "Use when writing or reviewing Python defaults, exception handlers, type checks, resources or concurrency, or setting up lint, type and test settings."
---
# Python gotchas card

## Traps
- A `[]`, `{}` or set default is built once and shared by calls. Default to `None`; in dataclasses use `default_factory`.
- `except:` also catches Ctrl+C and exit. Catch the narrowest type, translate with `raise New from err`, never swallow.
- Check-then-use races: try it and handle the failure.
- Use `is None`. `bool` passes `isinstance(x, int)`: test `bool` first. If only behaviour matters, type with a `Protocol`.
- Open files, locks and connections with `with`. A truthy `__exit__` return hides the exception. `@contextmanager` needs `try/finally` around `yield`.
- `with` on a `sqlite3` connection commits or rolls back, but does not close it.

## Concurrency
- Many waits, async libraries: asyncio. Blocking libraries: threads (`asyncio.to_thread` from async code). CPU-bound: processes (standard builds have a global lock).
- One blocking call in a coroutine stalls every task.
- Keep a reference to each spawned task, or use `TaskGroup` (3.11+).
- Process pools need a main guard and picklable arguments.

## New package
- `pyproject.toml`: `requires-python`, a dev dependency group, a `src/` layout so tests import the installed package.
- Ruff does lint, import order and format; do not run a second tool for these. Select rules under `[tool.ruff.lint]`, starting with E, F, I, B.
- mypy: strict for new code, module by module for old.
- pytest: set `testpaths`; coverage flags need `pytest-cov`.
