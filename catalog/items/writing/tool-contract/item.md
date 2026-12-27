---
name: tool-contract
description: "Use when connecting a CMS or publishing connector, or when a call fails or a tool seems missing. A fill-in sheet of tools, confirm flags, fields, limits and errors, taken from the live connector."
---
# Publishing connector contract

One sheet per connector, filled from the live connector, not from memory of a similar system. Publishing itself is <<item:publish-gated>>.

## Fill in

- Take every value from the tool list, its schemas, its documentation or a read-only call. Change no data just to fill a cell.
- Unsure is `unknown`. A missing action is `not exposed`. No key, token or password goes on the sheet.
- {connector}, and the {date} of the check. Recheck after a connector update or a surprising error.
- {tenant} the calls act on and the {author} name readers see, with a read-only way to check both.
- Per action: tool name, local setting that enables it, server capability, confirm flag. A listed tool can still be refused.
- {fields} that must be read fresh and passed back, and what a conflict reply looks like.
- Per updatable field: what happens when it is left out, sent as null and sent empty. These often differ.
- {limits} for uploads: size, formats, allowed source folders, alt-text field.
- Per error code: meaning, and whether to retry.
- {links}: how to see the public result, and the admin address.

## Skeleton

```markdown
# Connector: {connector} (checked {date})
Account: {tenant} | Author shown: {author}
| Action | Tool | Setting | Capability | Confirm flag |
|---|---|---|---|---|
| List | | | | |
| Read | | | | |
| Create | | | | |
| Update | | | | |
| Publish | | | | |
| Unpublish | | | | |
| Delete | | | | |
| Upload | | | | |
Pass back on change: {fields}
| Field | Left out | Null | Empty |
|---|---|---|---|
Upload limits: {limits}
| Error code | Meaning | Retry |
|---|---|---|
Live check: {links}
```
