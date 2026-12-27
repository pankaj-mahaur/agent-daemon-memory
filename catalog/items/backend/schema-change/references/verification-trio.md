# Three-state verification

Read when: a migration is written and not yet verified. Use scratch or copied databases only.

| State | Set-up | Passes when |
|---|---|---|
| Fresh | empty database, all migrations from zero | it completes and the schema is as planned |
| Upgraded | the last shipped schema with realistic rows, or a restored copy | only the new files run, and row counts change only as planned |
| Half-applied | some statements run by hand, no tracking row | the run completes, or fails with the recovery you wrote down |

Then run the apply command a second time: nothing may change.

- Compare the schemas of the fresh and upgraded databases (schema-only dump) and explain every difference.
- Compare row counts with the counts before the run, never with a number typed into the script.
- Check affected row counts. A lenient server mode can store a default where a strict one raises an error.
- A check script must exit non-zero when it fails.
