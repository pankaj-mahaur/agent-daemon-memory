---
name: read-only-mechanical-fence
description: "Use when a directory must never get touched again, such as vendored third-party or generated code: put a path-scoped deny rule in place and know which writes still get through."
---
# Fence a folder against edits

## Rule

A path you are told not to change stays unchanged by every route: edit tools, shell commands, scripts and helper agents. A blocked write is reported, not worked around.

In Claude Code the entry belongs in `.claude/settings.json` of the project, and it is yours to maintain. Keep everything already in that file: the new line joins the existing `permissions.deny` list, and the file is new only if none exists. For a `vendor` folder, a file with no other settings reads:

```json
{
  "permissions": {
    "deny": ["Edit(/vendor/**)"]
  }
}
```

- `Edit(path)` covers the file tools that write. A `Write(path)` rule does not match.
- In project settings `/vendor` starts at the project root. A true absolute path needs `//`.
- Use `Edit`, not `Read`, if the folder must stay readable.

Shell writes can get past it. The rule can catch redirects and commands the host recognises, such as `sed` or `tee`, but not a script that opens files itself. For a hard guarantee, add an operating system limit: sandbox, read-only mount or file permissions.

Test on a disposable copy: ask for a new file in the folder and expect a refusal. After real work, run `git status --porcelain -- vendor` (ignored or untracked-repo content may not show).

```print
https://code.claude.com/docs/en/permissions
```

## Why

A sentence in a prompt can be forgotten in a long session or missed by a helper. A deny rule blocks in every permission mode.

## Exceptions

- The user can have the fence lifted for a named change, such as a vendor update. The agent asks first, changes the rule only when the user asks for that, and restores it after.
- Regenerating a generated folder with its own tool is fine when the user asks for it; the agent says that the tool writes there.
