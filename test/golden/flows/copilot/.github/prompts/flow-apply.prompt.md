---
name: "flow-apply"
description: "Apply an unapplied flows result to your tree later, with the same per-file checks as the end dialog. Typed only: /flow-apply <run-id>. (beta, untested on GitHub Copilot)"
argument-hint: "<run-id>"
agent: "agent"
---
> Beta, untested on GitHub Copilot: no run in a real GitHub Copilot has checked this yet.

# /flow-apply

Run id: (the text the user typed after the command)

Apply works only on a result that is done or unapplied and whose last snapshot still verifies. Show the dialog first: the diff stat, the diff file's path and a **show diff** choice; then **Apply now** (skip my changed files, the default, or merge them) or **Not now**.

Apply takes an undo point first, then writes each changed file only when the file still holds what the run expects, checked right before each write. Files the user changed since the snapshot are skipped and listed unless they chose to merge them; git-ignored paths are never written. When any path is skipped, say "N of M changes skipped; the result may not build" and list the files that depend on them.

The write itself is the plugin's apply script, `<flows-cli> apply <run-id>`, run by you after the user's recorded choice; agents never run it.

Apply never writes a path with a `.git` component, a submodule entry, or a link whose target is absolute or leaves the tree: they are skipped and listed. When the run changes `.gitmodules`, `.githooks` or `.husky` (they set what git or a hook runner runs), the script writes nothing and prints them as `needsConfirm`: show them to the user, and only on their yes run it again with `--confirm-config-paths`.
