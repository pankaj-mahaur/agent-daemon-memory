---
name: security-pass
description: "Use when a change or app needs a security check before merge or release: auth, input, data, config and supply chain lenses, one finding format, and which severity levels block."
---

# Security pass

Read when: a change or app is about to get a lens-by-lens security review and you need its settings.

## Scope

Default is the diff; use the whole app on request. List the changed entry points first. Secret scan range: the commits of this change. That scan always runs, whichever lenses are skipped.

## Lenses

One reviewer each. Report a skipped lens as skipped with the reason, never as passed. The skip rules below are for a diff; for a whole app, skip a lens only when the app has no such surface.

| Lens | Check | Skip when |
|---|---|---|
| auth | server-side identity, permission and object ownership on every route and action; role names match across layers; cookie writes guarded against cross-site requests; login, reset and signup rate limited | no route, session, role or permission changed |
| data | no secrets or personal data in logs or errors; responses return only needed fields; exported cells starting `=`, `+`, `-` or `@` neutralised; row-level rules where offered | no data read, written or emitted |
| input | allow-list validation at the boundary; parameterised queries; user HTML sanitised; upload size, type and name limits; outbound requests built from input restricted | no input path, validation, query or upload code added or changed |
| config | no secrets in code, client bundle or history; no open cross-origin policy with credentials; security headers; debug off; least-privilege pipeline and cloud roles; no public database or bucket | no config, environment, build or infrastructure file changed |
| supply chain | new or bumped dependency justified; lockfile committed; audit run; build actions pinned | manifests, lockfiles and pipelines unchanged |

## Finding format

Severity, exploit path step by step, affected role or data, file and line, smallest fix, how to verify. No concrete path: it is a note, not a finding. Drop attacks that need a request nobody can actually send. An empty lens is a valid result.

## Block levels

| Severity | Meaning | Action |
|---|---|---|
| critical | an outsider without an account reads or changes other people's data or runs code | block |
| high | a signed-in user reaches other people's data or a higher role, an outsider does so only after a victim acts, or a live secret is exposed | block |
| medium | harm is limited, or needs conditions the attacker does not control | warn, record with an owner |
| low | a hardening gap with no direct harm shown | log |

## Quick mode

About 15 minutes before a merge: checks for the changed area only, the dependency audit, a secret scan of the commit range, response headers. End by stating what was not covered.

## Run acceptance

- No secret value appears in any output. Give file and line and say to rotate it: deleting it leaves it in history.
- Break things only on a disposable copy or throwaway branch, never on a deployed or shared system, and remove the change afterwards.
- Each fixed guard has a test that fails with the guard removed, and you saw it fail. For authorisation, use a role by endpoint matrix.
- Check the pass itself now and then: a planted unauthenticated write route must be flagged, and a clean sample must report nothing.
