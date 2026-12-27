# A worked example

Read when: you want to see the context, rejections and cost of one finished decision. The project is invented.

- Context: about 200 tenants with isolated data, two of three developers know only SQL, most reads join four tables.
- Rejected, a document store: each tenant could shape its own fields, but the four-table reads would move into application code.
- Rejected, one database per tenant: the strongest isolation, but every schema change would run 200 times.
- Decision: use one shared relational database with a tenant column on every table. Row-level security enforces isolation.
- Cost: a new table without a policy leaks data between tenants. Mitigation: a CI test fails when any tenant table lacks one.
