---
name: debug-facts
description: "Use when every session hunts again for how to restart things, read logs, refresh local data or flush caches in one project. A blank template that records these facts once, ahead of the next bug."
---
# Debug facts card

One page of facts about this project that debugging needs and general methods cannot know. Look for an existing card or runbook first and add to it. Otherwise save it as `docs/debug-facts.md`.

Rules for filling it:

- Write "unknown" until you have checked. Add the date of each check, and correct a fact the moment it proves wrong.
- Verify with read-only commands only. Never run a restart, reseed or flush to find out what it does: read the script.
- Record variable names and where secrets live, never a token, password or connection string with credentials.

## Fill in

- {project}: project name
- {services command}: lists what should be running; look in compose files, process manager config, service units, a Procfile or the README
- {process manager}: what keeps services up, or "a terminal per service"
- {restart command}: how to restart each service and the database; look where the services are defined
- {log locations}: file or command per service; look in logging config
- {seed command}: how to refresh test data; look in scripts and management commands
- {seed safety}: what it deletes and which databases it may run against, or "unread, do not run"
- {cache families}: which cache keys each kind of change touches, and the helper that clears them; search for cache get, set and delete calls
- {proxy file}: proxy, rewrite or middleware allow rules; dev server, web server and middleware config
- {api base variable}: where the client reads the API address; client environment files and the API client
- {ports}: each port and the service that owns it; start scripts and compose files
- {known flaps}: past causes of "sometimes it works"; fix commits and project notes
- {ledger path}: where traps are recorded
- {checked on}: date of the last check

## Skeleton

```markdown
# Debug facts: {project}
Last checked: {checked on}
## Services
List them: {services command}
Managed by: {process manager}
Restart: {restart command}
Ports: {ports}
Logs: {log locations}
## Data
Refresh: {seed command}
Safety: {seed safety}
## Caches
{cache families}
## Request path
Allow rules: {proxy file}
API base variable: {api base variable}
## History
Known flaps: {known flaps}
Trap ledger: {ledger path}
```
