// This repository is the Claude Code marketplace: the committed .claude-plugin/ and
// plugins/ must equal a fresh claude-code build (node scripts/build-host-packages.mjs --sync-marketplace).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, MARKETPLACE_PARTS } from "../scripts/build-host-packages.mjs";
import { PRODUCT } from "../src/product.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function files(dir, base = dir, out = new Map()) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, base, out);
    else out.set(path.relative(base, p).split(path.sep).join("/"), fs.readFileSync(p).toString("utf8").replace(/\r\n/g, "\n"));
  }
  return out;
}

test("the committed marketplace tree equals a fresh build", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ad-mkt-"));
  try {
    const dir = build({ out: path.join(tmp, "out"), targets: ["claude-code"] }).built["claude-code"];
    for (const part of MARKETPLACE_PARTS) {
      const want = files(path.join(dir, part));
      const have = fs.existsSync(path.join(REPO, part)) ? files(path.join(REPO, part)) : new Map();
      const stale = [...new Set([...want.keys(), ...have.keys()])].filter((k) => want.get(k) !== have.get(k));
      assert.deepEqual(stale, [], `${part}/ is stale: run node scripts/build-host-packages.mjs --sync-marketplace`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("marketplace.json lists the plugin by a relative source", () => {
  const m = JSON.parse(fs.readFileSync(path.join(REPO, ".claude-plugin", "marketplace.json"), "utf8"));
  assert.equal(m.name, PRODUCT.marketplace);
  assert.equal(typeof m.owner?.name, "string");
  assert.equal(m.plugins.length, 1);
  const [p] = m.plugins;
  assert.equal(p.name, PRODUCT.plugin);
  assert.match(p.source, /^\.\/plugins\//);
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO, p.source, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(manifest.name, p.name);
  assert.equal(manifest.version, p.version);
  assert.equal(PRODUCT.marketplaceRepo, "pankaj-mahaur/agent-daemon-memory");
});
