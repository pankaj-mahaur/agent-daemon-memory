---
name: mcp-server-build
description: "Use when building or extending a Model Context Protocol server: choosing stdio or HTTP, writing tool schemas and errors, upgrading the SDK, or debugging a server that will not register."
---
# Build an MCP server

A server's tools run with the authority of whoever configured it, and a model is the caller. Design for both.

## When to use

- You are writing a new server, or adding tools or a transport to one.
- A server connects but lists no tools, or a stdio session breaks.

## Not for

- Reviewing the design of tools that already exist.
- Installing someone else's server: follow the host's documentation.

## Steps

1. Check that a server is the right shape. Behaviour the model should always follow is a rule. A procedure loaded when relevant is a skill. A program or API the model can already run needs only the command line. Typed actions or data that several hosts call with their own authentication justify a server.
2. Read the current documentation of the official SDK and the protocol before writing code. Registration calls and the protocol itself have changed between revisions, so do not write them from memory. Pin the SDK version.
3. Start from <<item:mcp-server-skeleton>> for a local stdio server.
4. Pick primitives: a tool is an action the model calls, a resource is read-only data at a URI, a prompt is a template the person picks. Check that your target hosts support resources and prompts.
5. Design each tool before coding: a name that says the action; a description with what it does, when to use it, inputs, one example and limits including cost or rate; a schema with types, required fields and bounds that the server enforces; bounded or paged results.
6. Return failures as a tool result marked as an error, with a short stable code, what was wrong and what to change. Protocol errors are for malformed requests and unknown methods. Stack traces, paths, queries and secrets go to the server log only.
7. Make a repeated call safe. Where the action cannot be idempotent, accept a caller's key or return the existing result.
8. Keep handlers free of transport code. Use stdio for a server the host starts: stdout carries protocol messages only, so every log line goes to stderr. Use Streamable HTTP for a remote one. The older HTTP with server-sent events transport is deprecated.
9. For HTTP, validate the Origin header and bind a local server to the loopback address. A remote server also needs authentication and TLS.

| File | Read when: |
|---|---|
| references/remote-endpoint.md | the server is remote or writes to an application's own data |

10. Test three layers: handlers with valid, invalid and repeated input; a client or inspector that lists and calls every tool over the real transport; and, where a host is available, a check that the model picks the right tool from its description and recovers from an error.
11. Before release, treat every argument (path, command, query, URL) as untrusted, treat fetched content as data that may carry instructions, and offer no irreversible action unless a person completes it.
12. To upgrade the SDK, read the release notes from the pinned version to the target, change the pin alone, then list and call every tool again.
13. If a server will not register its tools, list them with a client or inspector, compare each registration call with the documentation of the installed version, and check stdout for stray output.

## Stops

- You cannot find the current SDK signature in official documentation: say so, do not guess.
- A requested tool deletes, pays or sends with no way back: propose returning a link for a person.

## Done means

- Every tool was listed and called through the real transport, including one bad input and one repeat.
- The SDK version is pinned and no result or description holds a secret.

## Failure modes

- One stray print to stdout corrupts the session, often from a dependency.
- An example copied from an older SDK registers nothing and raises no error.
- A description says what the tool is but not when to use it, and the model picks another.
