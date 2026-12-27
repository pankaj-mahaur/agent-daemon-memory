---
name: parity-table
description: "Use when a rebuild, new app or rewrite must not lose what the old one did, or to compare with another product. A side-by-side table of behaviour, what matches, what is missing, decision and proof."
---
# Parity table

The reference is another product, another platform of your own (your web client when you build the mobile one) or the previous version of your product. One row per behaviour, small enough that one test or one look can settle it. It installs as a new file at `docs/templates/parity-table.md` and never replaces an existing one.

Before you act on it, check three things:

- No row claims a sighting nobody made. An unseen behaviour is `inferred`, with no observed date.
- Every `defer` and `reject` says why.
- No row reads `done` with an empty proof cell.

## Fill in

- {surface}: the screen or flow being compared
- {reference}: what you compare against: another product, another platform of your own or the previous version
- {row}: a fixed number; do not renumber
- {behaviour}: what the user does and what the reference does back
- {evidence}: `signed-in` (seen in the product with an account), `public` (official public source, give the link), `own-code` (code or a running build of your other platform or previous version, give the file or screen) or `inferred` (unverified)
- {observed}: the date it was seen or the source was read, or "none"
- {ours}: missing, partial or present, with a few words
- {decision}: `ship now`, `adapt`, `defer` or `reject`, then the reason
- {proof}: the test, recording or check that shows ours does it, or "none"
- {status}: open, building, done or dropped

## Skeleton

```markdown
# Parity: {surface} against {reference}

| Row | Behaviour | Evidence | Observed | Our state | Decision and reason | Proof | Status |
|---|---|---|---|---|---|---|---|
| {row} | {behaviour} | {evidence} | {observed} | {ours} | {decision} | {proof} | {status} |
```

Products and platforms change. Re-check an old observed date before you build from that row.
