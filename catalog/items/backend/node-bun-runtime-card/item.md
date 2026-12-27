---
name: node-bun-runtime-card
description: "Use when choosing Node or Bun for a JavaScript or TypeScript project, considering a move, or unsure of commands in a repository that already uses Bun."
---
# Node or Bun

A decision card for a JavaScript or TypeScript project. It does not cover framework choice, deploy configuration or application bugs. Facts were checked against official documentation in December 2026.

## Read the repository first

Look at the lockfile, the manifest scripts and engines field, CI and the deploy target. An existing choice wins unless you are asked to change it. `bun.lock` or `bun.lockb` means Bun manages packages; it does not prove production runs on Bun.

## Choose

| Lean Node when | Lean Bun when |
|---|---|
| Tooling or a host assumes Node | New project or scripts where install and start time matter |
| Native add-ons are involved | You want one tool to run, install, test and bundle |
| A dependency has a known Bun problem | The deploy target supports Bun |

It is not all or nothing: Bun can be only the package manager or test runner while production runs Node.

## TypeScript

- Node runs `.ts` files by default from 22.18 and 23.6, by stripping types. Enums, runtime namespaces and parameter properties fail, `tsconfig.json` is ignored, and imports need file extensions.
- Node does not type-check. Keep a separate type check in CI whichever runtime you pick.

## If you move to Bun

| Task | Command |
|---|---|
| Install | `bun install` |
| Run a script | `bun run <name>` |
| Run a file | `bun <file>` |
| One-off tool | `bun x <tool>` |
| The project's own test script | `bun run test` |
| Bun's test runner | `bun test`, imports from `bun:test`, Jest-like |
| CI install | `bun install --frozen-lockfile` |

- Read the manifest's test script before picking a test command: `bun test` does not run it.
- Bun does not cover every Node API. Before moving, check the ones your code and main dependencies use against Bun's Node compatibility page.
- Commit one lockfile. Text `bun.lock` is the default since 1.2; older projects have `bun.lockb`.
- The trap that costs most: dependency install scripts run only for allowed packages, so a native dependency can install cleanly and fail at run time. List it in `trustedDependencies`. Setting that field replaces the built-in default list, so include every package that needs its scripts.
- Bun-only APIs tie the code to Bun. Avoid them in code that must also run on Node.

## Verify on a branch

Install, type check, full tests, build, then start it in an environment like the deploy target. Measure the speed gain on this project instead of quoting one. If any step fails and has no small fix, stay on Node.
