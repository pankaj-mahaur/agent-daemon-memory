---
name: out-of-scope-log
description: Use when an idea is declined for good, or one you turned down before is asked for again. Writes one file per idea holding the reason, so the debate is not reopened.
---
# Out-of-scope log

A rejected idea gets a short record in the project's own documents, where whoever weighs new requests will look. Group records by the underlying need, not by who asked or how it was worded, so that a returning idea meets the earlier answer.

- Record a real "no" to something that could have been built. A defect, or work that is only waiting its turn, stays in the normal backlog.
- Give the reason as a condition that can be checked later: the fact that makes the answer no today.
- When the idea comes back, test that condition first. If it still holds, answer from the record and note the new request there. If it no longer holds, update the record and weigh the idea afresh.
- The decision belongs to the user. You draft the record and they accept it.

## Fill in

- {concept}: the rejected idea, as a short title
- {not doing}: one sentence on what the project does not do
- {reason}: the condition that makes it a no, and what shows that it holds
- {prior requests}: links or numbers with their titles
- {decision date}: when it was decided, and by which role

## Skeleton

```markdown
# {concept}

{not doing}

## Why

{reason}

## Requests

{prior requests}

Decided: {decision date}
```
