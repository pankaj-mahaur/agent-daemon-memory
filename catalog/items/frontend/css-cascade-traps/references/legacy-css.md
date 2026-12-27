# New UI on an old stylesheet

Read when: you add a new block to a page whose old rules you cannot remove.

## Method

1. Put one wrapper selector around the block, with higher specificity than the old rules.
2. Redeclare every property you depend on. Anything you leave unset comes from the old rules.
3. Remove inherited decorations with `content: none` on `::before` and `::after`.
4. Add a `display: none` rule for `[hidden]` on each class that sets `display`.
5. Use `!important` on outline only to beat a legacy rule that removes or restyles it, and keep a visible focus ring.
6. Read computed values after transitions have finished.
7. Check the neighbouring sections, so that alternating backgrounds still alternate.
