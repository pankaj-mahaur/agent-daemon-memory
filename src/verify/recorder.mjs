// The opt-in Bash recorder (plan D5b, spike P0e): with verify.recorder=on, a test-runner
// command the agent ran is recorded into the verify evidence: exit code, counts, duration
// and the command with secrets scrubbed. Never the output itself.
// Pre-filter first: a command that isn't a test run costs one regex.

import { verifySetting } from "./settings.mjs";

export const RECORDER_STEP = "verify-recorder";
export const TEST_RUNNER = /(?:^|[\s;&|(])(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|npx\s+(?:vitest|jest)\b|(?:vitest|jest)\b|(?:python3?\s+-m\s+)?pytest\b|go\s+test\b|cargo\s+test\b|(?:mvn|mvnw|\.\/mvnw)\s+(?:[^;&|\n]*\s)?test\b|(?:gradle|gradlew|\.\/gradlew)\s+(?:[^;&|\n]*\s)?test\b)/;

/** Is this Bash call a test run the recorder looks at? No I/O. */
// After the runner, anything that could change its exit code or print counts of its own
// (`|| true`, `; echo "50 passed"`, a pipe) means the result isn't the runner's: not recorded.
const CHAINED = /\|\||&&|;|\||&|\n|`|\$\(|>/;
export function isTestRun(input) {
  if (String(input?.tool_name ?? "") !== "Bash") return false;
  const cmd = String(input?.tool_input?.command ?? "").slice(0, 4096);
  const m = TEST_RUNNER.exec(cmd);
  return Boolean(m) && !CHAINED.test(cmd.slice(m.index + m[0].length));
}

const exitOf = (r) => {
  for (const k of ["exit_code", "exitCode", "returnCode", "return_code", "status"]) if (typeof r?.[k] === "number") return r[k];
  if (r?.interrupted === true) return null;
  if (typeof r?.is_error === "boolean") return r.is_error ? 1 : 0;
  return null;
};

/** Record one test run. Returns the evidence file, or null (off, not a test run, nothing to record). */
export async function recordBash(input, { cwd, env = process.env, now = Date.now() } = {}) {
  if (!isTestRun(input)) return null;
  if (verifySetting("recorder", { env }) !== "on") return null;
  const dir = cwd || input?.cwd;
  if (!dir) return null;
  const r = input?.tool_response ?? {};
  const text = typeof r === "string" ? r : [r.stdout, r.stderr, r.output].filter((x) => typeof x === "string").join("\n");
  const { parseCounts } = await import("./run.mjs");
  let counts = null;
  try {
    counts = parseCounts(text.slice(-256 * 1024));
  } catch {}
  const exitCode = exitOf(r);
  const status = exitCode === 0 ? "pass" : exitCode == null ? (counts && counts.failed > 0 ? "fail" : "unknown") : "fail";
  const { writeEvidence } = await import("./evidence.mjs");
  return writeEvidence(dir, [{ id: "recorded-test-run", stack: ".", status, exitCode, durationMs: Number(r?.duration_ms ?? r?.durationMs) || 0, counts, commands: [[String(input.tool_input.command).slice(0, 2000)]] }], { env, now, budget: "recorder", sessionId: input?.session_id });
}
