// packs-2 P0.1a: the hook events and time limits table in docs/hosts.md is the memory routes of hooks/routes.mjs (ROUTES): the same
// host events, the same dispatcher events, the same limits, nothing missing and nothing extra.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ROUTES } from "../src/hooks/routes.mjs";

const doc = fs.readFileSync(new URL("../docs/hosts.md", import.meta.url), "utf8");

test("hook-timeouts-doc: the docs table equals ROUTES", () => {
  const rows = [...doc.matchAll(/^\s*\|\s*`([A-Za-z]+)`\s*\|\s*`([a-z.]+)`\s*\|\s*(\d+) s\s*\|\s*$/gm)].map((m) => ({ hostEvent: m[1], event: m[2], timeout: Number(m[3]) }));
  const want = ROUTES.filter((r) => !r.ad).map((r) => ({ hostEvent: r.hostEvent, event: r.event, timeout: r.timeout }));
  const key = (r) => `${r.hostEvent} ${r.event} ${r.timeout}`;
  assert.deepEqual(rows.map(key).sort(), want.map(key).sort());
  assert.equal(new Set(rows.map(key)).size, rows.length, "no row twice");
});

test("hook-timeouts-doc: the prose names the Stop deadline the code uses", async () => {
  const { STOP_DEADLINE_MS } = await import("../src/hooks/step-table.mjs");
  assert.match(doc, new RegExp(`deadline of ${STOP_DEADLINE_MS / 1000} s`));
});
