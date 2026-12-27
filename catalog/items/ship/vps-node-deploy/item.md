---
name: vps-node-deploy
description: "Use when a Node or Next.js app on one server behind a reverse proxy must be shipped, rolled back or fixed after a deploy. Release folders, health-checked switch and triage by HTTP status."
---
# Node deploy on one server

Ship, roll back and troubleshoot a Node or Next.js app on a single virtual server behind nginx, run by pm2 or systemd.

## When to use

- Deploying such an app, or rolling it back.
- A 502, 525 or new 404 appeared after a deploy or restart.
- Changing an env value or proxy setting on that host.

## Not for

- Setting up CI or containerising the app.
- Choosing between rollout strategies. Use <<item:rollout-strategy-picker>>.

## Steps

1. Read the project's deploy facts (<<item:deploy-facts>>): host alias, app root, service or process name, port, run-as account, health route, what else runs on the host. Never guess them. Read <<item:server-ops-safety>>.
2. Get a separate OK for each: push or merge, deploy, DNS or CDN change, server config change. A push to a branch with auto-deploy is a deploy.
3. Before deploying: type check, lint, tests and a production build or green CI, and confirm the change is merged into the branch the server pulls.
4. Layout: a repository clone, commit-named release folders, a `current` link, and a shared folder for the env file and uploads. Build and run as a non-root account. The app listens on loopback only. The working directory and start path in the service unit or process manager entry use `current`, not a release folder; check this before the first switch.
5. Deploy: fetch, create the release, install with the pinned package manager, link shared files, build while the old release keeps serving, run any migrations still needed (step 6), switch `current`, restart through the service manager, health check with retries. On failure switch back and restart, remove the broken release and exit non-zero. Print the live commit. Run it in a session that survives a dropped connection. Use <<item:atomic-release-script>> for the script form.
6. Migrations: find out whether the script runs them. If not, run additive ones from the new release after the build and before the switch of `current`, as their own approved step, after a backup. Leave destructive ones for a later release.
7. Verify from outside: status plus body size or a unique marker (a bare 200 can be an error page), the live commit or version (confirm after every restart, rollback included, that it changed as intended), key routes, security headers, and a restart count that is still stable minutes later.
8. Roll back: move `current` to the previous release and restart. This does not undo database changes.
9. Env changes: edit the shared file (owner only, mode 600). Server-only values need a restart; public build-time values (`NEXT_PUBLIC_` in Next.js) need a rebuild. Check presence by counting matching names, never print values, and confirm the running process has the new one.
10. Proxy changes: test the config (`nginx -t`), then reload. Do not restart it, which drops every site's connections. If the test fails, restore the old file. A new browser-side origin may also need the content security policy updated. Never edit certificate files the certificate tool manages.
11. Give every TLS server block on one address and port the same TLS options as the default block. A mismatch can show up behind a CDN as a 525 while direct HTTPS works.
12. Record the release, what was checked and what is open.

| File | Read when: |
|---|---|
| references/status-triage.md | an error or crash loop shows up |
| references/process-manager.md | choosing or debugging pm2 or systemd |

Rules for a shared host: do not delete or reset the process list, do not copy production data to a laptop, do not rewrite the deploy branch's history, let every git hook run, touch nothing belonging to neighbours, and report any edit made directly on the server.

Node build notes are in the node stack file of <<item:deploy-safely>>. Windows workstation traps belong to <<item:windows-node-dev-gotchas>>.

## Stops

- Deploy facts are missing.
- An approval was not given.
- The build or the config test fails.
- The way back is unknown.
- A fix would touch something that is not yours.

## Done means

- The intended commit answers live and passed the outside checks.
- The restart count is stable.
- The rollback command is stated and the release recorded.

## Failure modes

- Building inside the live folder breaks the running app before the switch.
- Building or running as root leaves files the deploy account cannot replace.
- A green pull request is taken for a merged one, and the old code is deployed again.
- A hand-made archive carries a local env file to the server.
- One failed request right after the switch is read as a bad release while the app is still booting.
- Rolling code back over a destructive migration leaves it failing on the new schema.
