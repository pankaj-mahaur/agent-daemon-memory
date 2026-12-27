---
name: conduct-kits
description: "Use when setting up one run or repository for an agent: pick a ready profile (shared, live system, attended, unattended), no interview, and record its modes, permissions, git gates and stops."
---
# Conduct profiles

Take the first profile that fits. Unsure between two: take the stricter. Wider permissions are added one at a time, by name. It installs as a new file at `docs/templates/conduct-kits.md` and never replaces an existing one.

| Profile | Fits | Work modes | Claude Code permission mode | Git |
|---|---|---|---|---|
| shared | a repository others also work in | `step-through` | `default` | each write asked for |
| investigate | a fault, an audit, anything live | `read-only` | `default` | none |
| attended | your own feature work, you are watching | `part-by-part` | `acceptEdits` | each write asked for |
| unattended | a clear goal with a test, you are away | `nonstop`, `commit-each` | `auto`, or `dontAsk` with an allow list | commits on a new branch only |

Traps:

- A work mode guides behaviour; the permission mode is what the host enforces. Set both.
- `acceptEdits` also runs `rm`, `rmdir`, `mkdir`, `touch`, `mv`, `cp` and `sed` on paths inside the working directory, with no prompt for most of them.
- `auto` runs an action when its classifier allows it, which is not a yes from you.
- Keep the bypass permission mode for a throwaway container or virtual machine. Deny rules still block there.
- `auto` as a default does not take effect from a project settings file. Set it in your user settings or at start.
- The text of a profile grants no push, merge, deploy, delete or spend, but the permission mode can still run some of them. For each one that must stop, add an ask or deny rule, for example on `rm` and on pushing.

Modes are set with the memory plugin's `mode` command and last one session. Without the plugin, paste the filled skeleton at the start of the session.

## Fill in

- {profile}: shared, investigate, attended or unattended
- {work modes}: from the row above
- {permission mode}: from the row above
- {branch}: the branch the work may be on
- {allowed freely}: named commands or folders, or "nothing extra"
- {never}: actions or paths that stay closed for this work
- {cap}: time, attempts or spend at which work ends
- {report}: what you want to see when it stops

## Skeleton

```markdown
# Conduct profile: {profile}
Work modes: {work modes}
Permission mode: {permission mode}
Branch: {branch}
Allowed with no prompt: {allowed freely}
Never: {never}
Each of push, merge, deploy, delete and spend needs its own yes.
## Stop and report when
- the same approach has failed twice
- the next step needs a yes that was not given
- the request and what is in the repository disagree
- the cap is reached: {cap}
## Report
{report}
```

Enforce each "Never" line with a permission deny rule where a rule can express it.

```print
https://code.claude.com/docs/en/permission-modes
```
