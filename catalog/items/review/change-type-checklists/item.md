---
name: change-type-checklists
description: "Use when the diff under review is clearly a migration, API, security, dependency, CI, feature flag, prompt, model or public docs change. Extra checks for each type."
---
# Change type checklists

Read when: a diff under review is clearly one of these types and you want the checks a general read tends to miss.

Run every list the diff matches: an API change may also carry a migration and a new dependency. Read the callers and config too, not only the diff. Report each failed check with file and line. Mark a check you could not run as not checked, never as passed.

## Migration or schema

- The reverse path exists and was run on a copy or disposable database; if the change cannot be reversed, it says so and names the backup or restore path.
- Existing rows survive: a new required column has a default or a backfill, and no record is left invalid.
- Lock time and index build on large tables are known. Filter, join and sort columns are indexed.
- No already-shipped migration is edited; a new one is added.
- Deploy order works: old code runs on the new schema, and new code survives the window before or after the migration.

## API

- Request and response shapes stay compatible, or the change is versioned.
- Each new field is deliberately required, optional or defaulted.
- Errors follow the project's error format.
- Every user-controlled field is validated.
- Existing clients that would break are named; docs and tests change with the code.

## Security-sensitive code

- Authentication and authorisation on every touched entry point, not only the obvious one.
- Queries are parameterised, output is escaped, uploads are limited by type and size.
- Secrets come from config; none, and no personal data, reaches logs.
- New roles, tokens and permissions have least privilege.
- A test proves the denied path is denied.

## Dependency

- Something already present, or a few lines, could not do the job.
- It has recent releases and its issues get handled.
- The licence permits this use.
- The size cost is acceptable.
- Install-time scripts were read.
- The lockfile diff holds only the intended changes.

## CI or infrastructure config

- Tried on a branch or a non-production target first.
- No secret or permission widened without need; nothing secret is printed.
- Cache keys change when their inputs change.
- The rollback path is known.
- You know which other pipelines or environments read this file.

## Feature flag

- Off by default.
- Can be switched off without a deploy.
- Both states are tested.
- Has a removal date and an owner.

## Prompt or model

- Old and new compared on the same fixed cases.
- Cost and latency compared.
- Behaviour defined for a failed or unavailable model.
- Code that parses the output accepts the new format.
- Model and prompt versions are pinned.

## Public docs

- Statements match what the code does.
- Examples were run.
- Links resolve.
- Dated facts carry a date.
- No internal names, hosts, paths or data.
