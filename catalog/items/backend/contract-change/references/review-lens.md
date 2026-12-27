# Review lens for an API change

Read when: reviewing a diff that changes what an API accepts or returns.

Report a finding only with a file and line. A recorded project decision is not a finding.

- A field removed or renamed.
- A type or nullability change; optional made required.
- A changed status code or error format.
- A list with no upper bound.
- A missing permission or ownership check.
- An internal field leaked into a response.
- Fixtures or mocks left on the old shape.
- A volatile value such as a timestamp in a body, which breaks conditional requests and caching.
