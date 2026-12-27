---
name: mcp-server-skeleton
description: "Use when starting a new MCP tool server in TypeScript and you want a working scaffold with one validated tool, one resource and a smoke test."
---
# MCP server skeleton

A server with no transport code (tool and resource), a stdio entry, a smoke test and the package file. Checked 2026-12-24 with version 2.6 of the TypeScript SDK on Node 26 (the SDK asks for Node 20 or later). Recheck the SDK docs if your major version differs: older code using the single `@modelcontextprotocol/sdk` package does not match.

## Fill in

- {server_name}: server and package name, lower case with hyphens
- {tool_name}: a specific verb and object, such as the action plus what it acts on
- {tool_description}: what it does, when to use it, when not; name any cost or rate limit
- {input_field}: an identifier for the one input; add more fields the same way
- {field_description}: what the value is and its format
- {resource_name}: a short name for the one read-only resource
- {resource_description}: what the resource contains
- {test_command}: how you run the smoke test, by default `npm test`

## Skeleton

Create `package.json` first, then the other files, then install and test. Installing adds the dependencies to that file, so do not overwrite it afterwards.

`package.json`

```json
{
  "name": "{server_name}",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "tsx test.ts"
  }
}
```

`src/server.ts` (the tool, no transport)

```ts
import {
  McpServer
} from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import * as resource from "./resource.js";

const reply = (text: string) => [{
  type: "text" as const, text: text }];
export function buildServer() {
  const server = new McpServer({
    name: "{server_name}", version: "0.1.0" });
  server.registerTool("{tool_name}", {
    description: "{tool_description}",
    inputSchema: z.object({
      {input_field}: z.string().min(1).describe("{field_description}") })
  }, async (input) => {
    const value = input.{input_field}.trim();
    if (value === "") return {
      isError: true, content: reply("{input_field} is blank. Send a value.") };
    return {
      content: reply("got " + value) };
  });
  resource.register(server);
  return server;
}
```

`src/resource.ts` (one read-only resource)

```ts
import type {
  McpServer
} from "@modelcontextprotocol/server";

export function register(server: McpServer) {
  server.registerResource("{resource_name}", "info://example.com/{resource_name}", {
    title: "{resource_name}", description: "{resource_description}",
    mimeType: "text/plain"
  }, async (uri) => ({
    contents: [{
      uri: uri.href, text: "read-only data" }]
  }));
}
```

`src/index.ts` (stdio only; logs go to standard error)

```ts
import {
  serveStdio
} from "@modelcontextprotocol/server/stdio";
import * as app from "./server.js";

serveStdio(app.buildServer);
console.error("{server_name} ready on stdio");
```

`test.ts`

```ts
import assert from "node:assert/strict";
import * as sdk from "@modelcontextprotocol/client";
import * as stdio from "@modelcontextprotocol/client/stdio";

const client = new sdk.Client({
  name: "smoke", version: "0.1.0" });
await client.connect(new stdio.StdioClientTransport({
  command: "npx", args: ["tsx", "src/index.ts"] }));
const call = async (value?: string) => (await client.callTool({
  name: "{tool_name}",
  arguments: value === undefined ? Object() : Object.fromEntries([["{input_field}", value]]) })).isError;
try {
  const listed = await client.listTools();
  assert.ok(listed.tools.some((t) => t.name === "{tool_name}"));
  assert.ok(!(await call("ok")));
  assert.equal(await call(), true);
  assert.equal(await call(" "), true);
  const read = await client.readResource({
    uri: "info://example.com/{resource_name}" });
  assert.equal(read.contents[0]?.uri, "info://example.com/{resource_name}");
  console.log("pass");
} finally {
  await client.close();
}
```

Install with exact versions, then run `{test_command}`:

```text
npm i --save-exact @modelcontextprotocol/server @modelcontextprotocol/client zod tsx
```

Interactive check:

```text
npx @modelcontextprotocol/inspector npx tsx src/index.ts
```

### Before you ship

- Nothing but protocol messages on standard output: one stray print breaks the stdio stream.
- Every input field is described and validated by the schema.
- Expected failures return an error result saying what to change, with no stack trace or secret.
- Retries are safe, or the description says they are not.
- The test still covers good input, missing input and rejected input.
