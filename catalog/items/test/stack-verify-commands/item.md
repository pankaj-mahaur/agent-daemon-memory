---
name: stack-verify-commands
description: "Use when unsure how to run tests or one test file, lint, format, type check or build in any repo, including an unfamiliar one: find the commands it declares, with usual ones for common languages."
---
# Verify commands by stack

The project's own declaration wins, in every stack: its commands, flags and thresholds. The tables below only say what is usual. Use a row when the tool is configured there; an empty cell beats a guess.

Run cheapest first: format check, lint, types, unit tests, build, then slow or outside-facing checks.

## Find what the project declares

Look for each kind (build, test, lint, types) on its own: a source that names one kind does not end the search for the others. For each, take the first that answers:

1. Pipeline config: the test, lint, type check and build steps that run on each change, such as `run` steps in the files under `.github/workflows`.
2. Manifest scripts, such as `scripts` in `package.json`: `test` (with `pretest` and `posttest`), `build`, `lint`, `typecheck`.
3. For tests, pytest's config file. The first match wins and files are never merged: `pytest.toml`, `.pytest.toml` (both need pytest 9.0), `pytest.ini`, `.pytest.ini`, a `pyproject.toml` with a pytest table, `tox.ini`, `setup.cfg`.
4. Task runner or build files, the instruction file, the readme or contributor notes.
5. A tool's own config file or dependency, such as a Ruff or ESLint config. It declares the tool, not the flags: take the usual command from the tables below and name the file as its source.

Never run deploy, publish, migrate or credential-using steps found there. Show each chosen command and its source before its first run. If nothing declares a kind you need, say so and ask: a guessed command can exit 0 after testing nothing.

In a monorepo or a mixed mobile project, look in each part. Tests that need a device or emulator are not run until one is available.

## Find the stack

Look in every package of a monorepo, and skip vendored, generated and build folders. The table covers the stacks with command rows below; for others, and for frameworks and tools, see `references/signals.md`. For a whole profile of the project, with size and risk signals, use the project-profile agent.

| Signal file | Stack |
|---|---|
| `package.json` | Node; the lockfile picks npm, pnpm, yarn or bun |
| `pyproject.toml`, `requirements.txt`, `Pipfile` or `setup.py` | Python |
| `manage.py` | Django (also use the Python rows) |
| `go.mod` | Go |
| `Cargo.toml` | Rust |
| `pom.xml` or `build.gradle(.kts)` | Java with Maven or Gradle |

## Node

The commands are written for npm. Use the manager the lockfile names instead. With pnpm, leave out the `--` and pass arguments directly (`pnpm test <file>`, `pnpm test --coverage`), because pnpm forwards a `--` to the script.

| Gate | Command |
|---|---|
| lint, types, format | the project's scripts; a project may type-check only during build |
| tests | `npm test` |
| one file | `npm test -- <file>` |
| by name, Jest | `npx jest -t "<name>"` |
| coverage, Jest | `npm test -- --coverage` |
| build | `npm run build` |
| advisories | `npm audit` (`npm audit fix` changes dependencies) |
| end to end, Playwright | `npx playwright test` |

`npx` can offer to download a missing tool. Ask first.

## Python

| Gate | Command |
|---|---|
| format check | `ruff format --check .` or `black . --check` |
| import order | `isort . --check-only` |
| lint | `ruff check .` |
| types | `mypy .` |
| tests | `pytest` (`-x` stops at first failure, `--lf` reruns last failures) |
| one test | `pytest path/test_x.py::test_name`, or `-k <expr>` |
| coverage (pytest-cov) | `pytest --cov=<package> --cov-report=term-missing` |
| advisories | `pip-audit`; code scan `bandit -r .` |

## Django

| Gate | Command |
|---|---|
| system check | `python manage.py check` |
| deploy settings | `python manage.py check --deploy --fail-level WARNING` with production-like settings; by default only errors fail it |
| missing migration | `python manage.py makemigrations --check` |
| pending migrations | `python manage.py migrate --check` on a local or disposable database; `showmigrations` only lists them |
| tests | `python manage.py test`, or `pytest` if the project uses it |

## Go

| Gate | Command |
|---|---|
| format check | `gofmt -l .` (lists files; fail on any output, not on the exit code) |
| lint | `go vet ./...` |
| build and types | `go build ./...` |
| tests | `go test ./...` |
| one test | `go test ./pkg -run '^TestName$' -count=1` |
| races | `go test -race ./...` |
| coverage | `go test -cover ./...` |

Go caches passing results. `-count=1` forces a real run.

## Rust

| Gate | Command |
|---|---|
| format check | `cargo fmt --all -- --check` |
| lint | `cargo clippy --all-targets -- -D warnings` if the project denies warnings |
| types | `cargo check` |
| tests | `cargo test` |
| one test | `cargo test <name>` (a substring match) |
| build | `cargo build --locked` |

## Java

| Gate | Maven | Gradle |
|---|---|---|
| all checks | `./mvnw verify` | `./gradlew check` |
| tests | `./mvnw test` | `./gradlew test` |
| one class | `./mvnw test -Dtest=ClassName` | `./gradlew test --tests ClassName` |
| build | `./mvnw package` | `./gradlew build` |

Use the wrapper if the project has one. Gradle may mark tests up to date without running them.

## Report

A mobile app or another language has no table: the declared command is the answer, and the build tool's official documentation shows how to run one test.

List each gate as passed, failed, not run or blocked, with exit code and test counts. "No tests found", a filter that matched nothing, a skip or a timeout is not a pass.

Two lockfiles or two test runners: report both and ask which is current. Coverage and migration commands must never point at a real database. Ask before anything that downloads tools or touches a shared environment.
