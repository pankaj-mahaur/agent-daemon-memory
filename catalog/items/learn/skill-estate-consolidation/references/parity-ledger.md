# Parity ledger

Read when: checking that a merged skill still holds what its parents held.

Every rule of every parent gets a row, including rules the base already had.

| Parent | Rule | State | New location or reason |
|---|---|---|---|
| location | one sentence | kept | section |
| location | one sentence | merged | section, and what it was combined with |
| location | one sentence | dropped | why it no longer applies |

Checks:

- No empty state and no dropped row without a reason.
- Compare the wording of every merged row for changed scope: a narrow ban made total, a should made must, a lost exception.
- Count rows per parent against that parent's rule list. A mismatch means a rule was skipped.
- Show the user the dropped rows on their own.
- Have someone who did not write the merge reread one parent in full against the result.
