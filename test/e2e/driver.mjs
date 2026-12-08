// E2E helper: runs the INSTALLED package's own code (never the repo's src/).
//   node driver.mjs <pkgDir> cli <args...>   main() as a terminal would (isTTY true)
//   node driver.mjs <pkgDir> trust           what Codex's /hooks review would record
import path from "node:path";
import { pathToFileURL } from "node:url";

const [pkg, mode, ...argv] = process.argv.slice(2);
// `node --test` picks up every file under test/: run bare, there is nothing to do.
if (!pkg) process.exit(0);
const mod = (rel) => import(pathToFileURL(path.join(pkg, "dist", "src", ...rel.split("/"))).href);

if (mode === "cli") {
  // The built package has no test stand-ins: a terminal is faked on the real streams.
  for (const s of [process.stdin, process.stdout]) Object.defineProperty(s, "isTTY", { value: true, configurable: true });
  const { main } = await mod("memory-install/cli.mjs");
  const code = await main(argv, { ctx: { ask: async () => "n" } });
  process.exitCode = code ?? 0;
} else if (mode === "trust") {
  const fs = await import("node:fs");
  const { makeContext } = await mod("memory-install/install.mjs");
  const { codexTrust, codexTrustHash, snakeEvent } = await mod("memory-install/setup.mjs");
  const ctx = makeContext({ out: () => {} });
  const rows = [];
  for (const t of codexTrust(ctx)) {
    if (!t.key) continue;
    const parts = t.key.split(":");
    const [hi, gi, ev] = [Number(parts.at(-1)), Number(parts.at(-2)), parts.at(-3)];
    const doc = JSON.parse(fs.readFileSync(t.item.file, "utf8"));
    const hostEvent = Object.keys(doc.hooks).find((k) => snakeEvent(k) === ev);
    const group = doc.hooks[hostEvent][gi];
    rows.push({ key: t.key, hash: codexTrustHash(hostEvent, group.matcher, group.hooks[hi]) });
  }
  process.stdout.write(JSON.stringify(rows));
} else {
  console.error(`unknown mode ${mode}`);
  process.exitCode = 2;
}
