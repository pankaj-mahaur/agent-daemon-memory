#!/usr/bin/env node
// The hook dispatcher's process entry (plan L2), run in exec form so no shell sits in front of it:
//
//   node <root>/bin/hook.mjs <event> [--host claude|codex] [--plugin] [--memory-only]
//
// The body is src/hooks/dispatch.mjs (dispatchHook, also exported in process from ./hooks):
// this wrapper reads stdin once, hands it over, writes the answer and exits 0 once stdout
// has drained. Never another code — a decision travels as JSON, and Codex reads exit 2 as a
// block while both hosts report other codes as a failed hook. --memory-only (the launcher's)
// lets a step pass through when an older `ad …` entry runs it (src/hooks/dispatch.mjs).

const args = process.argv.slice(2);
const event = args[0] ?? "";
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] ?? null : null;
};

// Set for the whole process (dispatchHook puts back what it found, so they stay): work a
// step leaves running until exit still sees them.
if (flag("--host")) process.env.AD_HOOK_HOST = flag("--host");
process.env.AD_HOOK_NO_MIGRATE = "1";
process.env.AD_HOOK_EVENT = event.slice(0, 40);

// The whole payload up to tool.before's cap (the dispatcher cuts other events to its own).
const MAX = 64 * 1024 * 1024;
const readAll = () =>
  new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let over = false;
    process.stdin.on("data", (b) => {
      if (over) return;
      size += b.length;
      if (size > MAX) over = true;
      else chunks.push(b);
    });
    process.stdin.on("end", () => resolve({ text: Buffer.concat(chunks).toString("utf8"), over }));
    process.stdin.on("error", () => resolve({ text: Buffer.concat(chunks).toString("utf8"), over: true }));
  });

// Exit 0 once stdout has drained (a pipe can lose a write cut off by exit).
const done = () => process.stdout.write("", () => process.exit(0));

try {
  const { text, over } = await readAll();
  const { dispatchHook } = await import("../src/hooks/dispatch.mjs");
  const r = await dispatchHook(event, text, { host: flag("--host"), plugin: args.includes("--plugin"), memoryOnly: args.includes("--memory-only"), over, processStart: true });
  process.stdout.write(r.text);
} catch {
  // dispatchHook never throws; a module that fails to load still answers {}.
  process.stdout.write("{}");
}
done();
