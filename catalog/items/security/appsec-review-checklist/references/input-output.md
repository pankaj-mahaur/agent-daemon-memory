# Input and output rows

Read when: the change takes user input, builds a query or command, fetches a URL, stores files or renders content.

| Check | Failing | Passing | Find | Prove | Default | Skip when |
|---|---|---|---|---|---|---|
| Schema at the boundary | block-list or ad hoc checks | allow-list schema on the raw value | handlers reading the body | send extra and wrong-typed fields | Medium | no input |
| SQL | string building or interpolation in raw queries | placeholders | search raw query calls | quote characters act like nonsense text | Critical | query has no input |
| Command | shell string | argument list, no shell | process spawn calls | metacharacters act like text | Critical | no process calls |
| Template and NoSQL | input used as template or operator object | input treated as data only | template render from strings, filters built from the body | send an operator object | High | neither used |
| SSRF | any user URL fetched | resolved and allow-listed; internal and metadata addresses blocked; rechecked after each redirect | outbound fetch calls | URL that redirects to a loopback address on your own test host | High | URL is fixed |
| Path traversal | input joined to a path and used | path resolved, then confirmed inside the base folder | file reads and writes | dot-dot segments | High | no input in paths |
| Uploads | name and type trusted | size cap, extension, type and content sniffing, stored outside the web root | upload handlers | oversized and mislabelled file | High | no uploads |
| Unsafe decoding | code-capable format from users | data-only format | pickle, native serialisers, unsafe YAML loaders | review only, do not build a payload against shared systems | Critical | source is only your own local file |
| XSS | raw HTML from input | escaping by default, tag allow-list sanitiser | raw-HTML and safe-marking helpers | markup in a field renders as text | High | no rendered input |
| Content security policy | inline or eval script allowed | nonce or hash | response headers | inline script is blocked | Medium | no HTML served |
| Open redirect | next-URL parameter used as is | value parsed, resolved against your own origin and required to match it, or an allow-list | redirect calls taking input | a full external address, a double-slash address and a slash-backslash address, all on a reserved example domain, are refused | Medium | target is fixed |
| CSV export | cell starting with = + - @ | prefixed with an apostrophe | export code | export such a value and open it | Medium | no exports |

Smells that deserve a second look: a validator that pattern-checks one field while its neighbour is only truncated; output that is validated and then not escaped; an allow-list exemption matched on a field name but not on its value.

## Before you sign off this part

- Every new input has a schema.
- Every query and command takes input as data.
