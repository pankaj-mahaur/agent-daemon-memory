// Installer security: backups of a host's config are owner-only (dirs 0o700, files 0o600),
// and the ad-root folders the installer creates are 0o700.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { backup } from "../src/memory-install/fsx.mjs";
import { writeGuard } from "../src/memory/launch/dists.mjs";

const posix = process.platform !== "win32";
const mode = (p) => fs.statSync(p).mode & 0o777;
const fresh = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ad-modes-")), "ad-root");

test("backup: file 0o600, folders 0o700, even in a root created by a permissive umask", { skip: !posix }, () => {
  const old = process.umask(0o022);
  try {
    const root = fresh();
    const dest = backup(root, "claude-code", "/x/settings.json", Buffer.from("{}"));
    assert.equal(mode(dest), 0o600);
    assert.equal(mode(path.dirname(dest)), 0o700);
    assert.equal(mode(path.join(root, "memory", "backups")), 0o700);
    assert.equal(mode(root), 0o700);
  } finally {
    process.umask(old);
  }
});

test("backup tightens a backups folder an older version left at 0o755", { skip: !posix }, () => {
  const root = fresh();
  const dir = path.join(root, "memory", "backups", "claude-code");
  fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
  fs.chmodSync(dir, 0o755);
  fs.chmodSync(path.dirname(dir), 0o755);
  backup(root, "claude-code", "/x/config.toml", Buffer.from("a=1"));
  assert.equal(mode(dir), 0o700);
  assert.equal(mode(path.dirname(dir)), 0o700);
});

test("the launch folder is created 0o700", { skip: !posix }, () => {
  const old = process.umask(0o022);
  try {
    const root = fresh();
    writeGuard(root, { route: "clone", path: "/some/clone", version: "3.4.0" });
    assert.equal(mode(root), 0o700);
    assert.equal(mode(path.join(root, "memory", "launch")), 0o700);
  } finally {
    process.umask(old);
  }
});
