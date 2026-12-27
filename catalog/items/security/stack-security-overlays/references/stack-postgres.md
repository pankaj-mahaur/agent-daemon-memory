# Hosted Postgres with row-level security

Read when: clients reach Postgres through a public API key and row policies.

Test with two ordinary users through the API with the public key. An admin SQL console skips the policies and proves nothing.

| Setting or trap | Fail | Pass | Prove it |
|---|---|---|---|
| Exposed tables | row security off: the public key reads all | on for every table (on with no policy denies all) | query the catalog (`pg_class.relrowsecurity`) for tables with it off |
| Policies | one broad read policy | separate rules for select, insert, update, delete | list `pg_policies` |
| Insert and update | the check on the new row does not tie it to the caller, such as `WITH CHECK (true)` | insert ties it in `WITH CHECK`; update in `WITH CHECK`, or in `USING`, which applies when `WITH CHECK` is absent (writing both is clearer, not required) | A inserts a row with B's id, then tries to set B's id on an own row |
| Identity in policies | role read from user-editable metadata | user-id column compared with the authenticated id | edit metadata, retry |
| Service key | in client code or a public variable | server only; it bypasses row security | search the client bundle |
| Views | run with the creator's rights | `security_invoker` views (Postgres 15 and later) | select from the view as another user |
| `security definer` functions | open to all, unset search path | fixed `search_path`, execute revoked from public roles | call it with the public key |
| File storage | buckets without policies | per-bucket policies | fetch B's file as A |
| Anonymous access | returns rows by accident | returns nothing unless intended | request without a session |
