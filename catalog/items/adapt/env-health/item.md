---
name: env-health
description: "Use when everything is failing on your machine at once, or a new machine or fresh clone must be proved ready: builds, tests and runs a real job, finds which service is down and fixes that layer."
---
# Env health

Prove the development stack works before touching code. Probe from the bottom layer up and stop at the first failure: everything above it fails too, with misleading errors.

## When to use

- A new machine or a fresh clone has to be declared ready.
- The stack is dead or several things broke at once after it "worked yesterday", and it has to be repaired.
- A list of what is up is not enough: database, cache, queue worker, tunnel and app server must be shown doing real work.

## Not for

- A bug in product code while every service answers.
- Finding out which stack and commands a project uses.
- Tests that pass locally and fail only on CI.
- A read-only report of what is up, with nothing built, started or changed: use health-check.

## Steps

1. **Find the probe list.** Read the project's setup notes, scripts and env example. If no list exists, build one: for each service, one command that does a real operation and the output that means success.
2. **Order it** by dependency and run one layer at a time:

| Layer | Probe | Passing means |
|---|---|---|
| Toolchain | versions of the runtime and package manager | they match what the project pins |
| Install and config | dependencies present; names in the env example against names set | no missing module, every name present |
| Transport | tunnel, VPN or container network | the port is held by the process you expect |
| Data services | a query and a cache ping with the app's own connection string | right database name and expected schema |
| Build | the project's own build command | exit 0, output seen |
| Tests | the project's own test command | exit 0, output seen |
| Workers and app | start them | the start log lists the queues or routes expected |
| End to end | enqueue a no-op job, or call one real endpoint | the worker logs it as completed |

   Check env variables by name only: test whether each is present. Never print the env file or any value.

3. **Check who owns the port**, not only that something listens. A local database already on the default port means a forward to the server never binds, and your queries silently reach the wrong data. Use one of these:

```text
ss -ltnp
lsof -nP -iTCP:5432 -sTCP:LISTEN
Get-NetTCPConnection -LocalPort 5432 -State Listen
```

4. **Run the end-to-end probe** even when every ping passes. A worker can start cleanly and still not be subscribed. Use a no-op or stub path, so the probe spends no paid API calls.
5. **On a failure, fix the lowest red layer only**, then rerun from that layer upward. Do not edit anything above it.
6. **Report** one line per layer: OK, FAIL with the raw error line, or NOT RUN. A layer behind a failure is NOT RUN, never assumed fine.

For shell, path and line-ending failures, use <<item:windows-safe-commands>>.

Common root causes, by symptom:

| Symptom | Look first at |
|---|---|
| Connection refused everywhere | the tunnel or the container, not the app |
| Repeated retry or reconnect errors from a queue client | a stale tunnel or a stopped cache |
| "variable is not set" with the env file present | the start command does not load that file |
| Tables missing | migrations not applied to this database |
| Cannot find a workspace package | dependencies not installed from the repository root |
| Install tool complains of two versions | the version is pinned in two places; keep one |

## Stops

- Before applying migrations or restarting a service on a shared or remote server.
- Before stopping a process you did not start, including whatever holds a wanted port.
- A probe would cost money or write real data.
- A secret is needed that is not on the machine: ask for it to be set, never to be pasted into the chat.

## Done means

- Every layer has OK with its output, or the first failing layer is named with its error.
- The end-to-end probe completed, or is marked NOT RUN with the reason.
- A probe that was missing or wrong is proposed as an edit to the project's setup notes.

## Failure modes

- A health endpoint returns success without touching the database, so the check is green and the app is dead.
- The probe uses a different connection string from the app and tests a different server.
- A process started before the env file changed still runs with the old values. Restart it before judging.
