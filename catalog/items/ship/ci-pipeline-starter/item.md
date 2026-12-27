---
name: ci-pipeline-starter
description: "Use when nothing runs automatically on pull requests yet. GitHub Actions skeletons for JavaScript, Python, Go and Rust: automated lint, format, type and test checks, with blanks for your commands."
---
# CI pipeline starter

Printed text to copy and adapt. Look for an existing workflow first and extend that one. Where the project has its own scripts, they replace the commands here.

## Fill in

- {default branch}: the branch work merges into
- {test command}: how the tests run locally

Runtime versions come from a file in the repository (`.nvmrc`, `.python-version`, `go.mod`, `rust-toolchain.toml`), so your machine and the pipeline agree. Add the file if it is missing.

| Language | Lint | Format check | Types | Tests |
|---|---|---|---|---|
| JavaScript, TypeScript | `eslint .` | `prettier --check .` | `tsc --noEmit` | the package's test script |
| Python | `ruff check .` | `ruff format --check .` | `mypy .` | `pytest` |
| Go | `go vet ./...` | `gofmt -l .` must print nothing | the compiler | `go test ./...` |
| Rust | `cargo clippy --all-targets -- -D warnings` | `cargo fmt --check` | the compiler | `cargo test` |
| Ruby | `rubocop` | `rubocop` | Sorbet, if used | `rspec` |

Each tool must be a dev dependency in the lock file or requirements file, or the step fails or fetches a different package. Drop the type line when the project has no TypeScript or type checker.

Before the first push, run all four gates locally, and apply the formatter first. A common trap is `gofmt -l`: it exits 0 even when it lists files, so test for empty output.

Then push on a throwaway branch, open a pull request and break one gate on purpose. It must go red. Revert.

## Skeleton

Every file starts with this head. Add one `check` job below `jobs:`.

```yaml
name: ci
on:
  pull_request:
  push:
    branches: ["{default branch}"]
permissions:
  contents: read
jobs:
```

JavaScript (npm; another package manager needs its own setup step):

```yaml
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Get the code
        uses: actions/checkout@v7
      - name: Set up the toolchain
        uses: actions/setup-node@v7
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npx --no-install eslint .
      - run: npx --no-install prettier --check .
      - run: npx --no-install tsc --noEmit
      - run: "{test command}"
```

Python:

```yaml
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Get the code
        uses: actions/checkout@v7
      - name: Set up the toolchain
        uses: actions/setup-python@v7
        with:
          python-version-file: .python-version
          cache: pip
      - run: pip install -r requirements.txt
      - run: ruff check .
      - run: ruff format --check .
      - run: mypy .
      - run: pytest
```

Go:

```yaml
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Get the code
        uses: actions/checkout@v7
      - name: Set up the toolchain
        uses: actions/setup-go@v7
        with:
          go-version-file: go.mod
      - run: test -z "$(gofmt -l .)"
      - run: go vet ./...
      - run: go build ./...
      - run: go test ./...
```

Rust:

```yaml
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Get the code
        uses: actions/checkout@v7
      - run: rustup toolchain install
      - run: rustup component add clippy rustfmt
      - run: cargo fmt --check
      - run: cargo clippy --all-targets --locked -- -D warnings
      - run: cargo test --locked
```

Build once on the main branch, then deploy that same file. Here `dist` is the build output folder, and only its content is packed:

```yaml
  build:
    needs: check
    if: github.ref == 'refs/heads/{default branch}'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Get the code
        uses: actions/checkout@v7
      - run: mkdir -p dist && echo "replace with a build into dist" && tar -czf "app-$GITHUB_SHA.tar.gz" -C dist .
      - uses: actions/upload-artifact@v7
        with:
          name: app
          path: "app-*.tar.gz"
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/download-artifact@v8
        with:
          name: app
      - run: echo "staging, smoke test, then production"
```

Common first failures:

- `npm ci` refuses to install: the lock file is out of step with `package.json`. Run `npm install` and commit the lock file.
- A name or property is not found: a symbol was renamed and a call site was missed. Search for the old name.
- Unused imports or format drift: run the formatter and the linter locally, fix, and commit.

Rules that keep it safe:

- Manual approval needs required reviewers set on the environment; check that your plan offers it.
- Keep secrets in the CI secret store. Do not hand them to code from a fork's pull request.
- Pin third-party actions to a commit, and images to a version.
- Upload test reports with `if: always()`, or a failed run has none.
- Start any database the tests need inside the job.
- Database migrations run from one job, not from every instance.
- A second package in the same repository needs its own gates; it often has none.

Action major versions checked on 2026-12-24.
