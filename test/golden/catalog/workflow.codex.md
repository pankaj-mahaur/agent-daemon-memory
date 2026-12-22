==> orchard-walk/SKILL.md <==
---
name: orchard-walk
description: "Use when orchard walk."
license: MIT
version: 1
metadata:
  catalog-id: "orchard-walk"
  catalog-version: "1"
  catalog-sha: "364d2a4219d4"
---
# Orchard walk

## Steps

Count first with catalog_get orchard-check, then $verify-change.

```text
<<item:orchard-check>>
```
==> orchard-walk/agents/openai.yaml <==
policy:
  allow_implicit_invocation: false
