# Conflict surface table

Read when: the same files conflict on most merges and the project needs its own list.

Keep one table in the project's docs. Look for it before creating one. After each merge, add the files that needed hand work.

| File | What collides | Strategy | Check after |
|---|---|---|---|
| dependency manifest | both sides add packages | union, then regenerate the lock file | install from clean |
| route list | both sides add routes | union | no two entries for one path |
| migration folder | same number or two heads | renumber or merge heads | run on a database copy |
| global styles | new blocks at the end | union | build and look at one page |

The rows are examples; replace them with yours.
