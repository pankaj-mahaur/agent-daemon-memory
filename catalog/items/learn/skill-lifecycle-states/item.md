---
name: skill-lifecycle-states
description: "Use when a skill is experimental, unfinished, obsolete, replaced or unused: mark it draft, active or deprecated, switch it off without losing it, and decide whether to delete or keep it."
---
# Skill lifecycle stages: draft to retired

Read when: a skill is not ready for others, is about to be released to them, or should stop being used.

## Three states

Mark the state under `metadata:` in the frontmatter, not as a new top-level key, which some validators and hosts reject:

```yaml
metadata:
  status: draft
```

Check that your host and lint accept it and that the skill still loads. If not, let the folder that holds the skill mean its state.

| State | Meaning | Installed by default sets |
|---|---|---|
| `draft` | being written or tried | never |
| `active` | ready to use | if a set lists it |
| `deprecated` | kept for reference only | never, by any set |

The field does nothing by itself. Make your lint and installer read it, and fail the check when an install set names a draft or deprecated skill. A host does not necessarily honour a custom field, so keep draft and deprecated skills in named folders outside every folder it scans.

## Draft

Mark a skill draft when any of these holds:

- it is incomplete: frontmatter exists but the body or examples need work
- it is experimental and on trial
- its trigger wording is still being tuned and it must not fire on its own yet

To try a draft, point the agent at its file in one session rather than shipping it.

## Promote to active

1. Run the skill lint. It must pass with no errors.
2. Add the skill to the index of its category.
3. If it should be installed by default, add its name to the install set.
4. Change the state, move the folder into a scanned folder, then confirm it loads and triggers on a request in a user's words.

## Deprecate

Deprecate when a newer skill replaced it, the pattern it teaches no longer matters, or it is stale and rewriting costs more than retiring it.

1. Set the state and name the replacement in the skill, or write that there is none.
2. Remove it from every install set.
3. Move its folder to one named retired folder outside every scanned folder.
4. Search other skills and instructions for its name and repoint them.
5. Check that existing installs no longer carry it. Leaving an install set may not remove a copy already on a machine.

Move it, do not delete it. Keeping a text file costs almost nothing, while rebuilding the knowledge after a later incident costs a lot. A vendor or tool-managed skill is different: uninstall it through its installer. Two exceptions need removal, not deprecation: the file holds a secret or private data, or you have no right to keep it. A leaked secret must also be rotated, since history still holds it.

## Check

After any state change, list what each install set would install. No draft or deprecated name may appear. Then list the scanned folders: none may hold one.
