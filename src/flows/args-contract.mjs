// The args a flows workflow script reads (`A.<key>` in its text and in the shared prelude) and
// what each key means, so the preset's skill text lists exactly the keys the script takes and a
// test can compare the two (a spike on the first host runs: the skill said "the run's roots", the script read
// `root`, `meta` and `base`, and the call failed). Pure.

/** What the preset tells the model about each key; a key the scripts read must have a line here. */
export const ARG_DOCS = Object.freeze({
  runId: "the run id (from `runs start` or the run's setup line)",
  pointerCheck: "the pointer-check command, quoted, exactly as given above",
  root: "the absolute path of the run's workspace (the git worktree the snapshot step made)",
  meta: "the absolute path of the run's `.flows-meta` folder, which holds the snapshots",
  base: "the 40-hex commit of the base snapshot the main thread made (`end-0`'s parent)",
  session: "your session family (`opus`, `sonnet`, `haiku`, `fable` or `unknown`)",
  profile: "the saved profile",
  caps: "the saved caps; they can only lower the shipped ones",
  canary: "the absolute path of the run's canary file, from `flows state canary`",
  relaunch: "how many times this run was relaunched (0 the first time; at most 3)",
  checks: "the check commands, as strings",
  picks: "the skills the user named",
  plan: "the plan (or the plan so far)",
  bar: "the exit bar for the loop",
  task: "the task or bug report",
  lenses: "the review lenses",
  scope: "what to review, or the scope with its assumptions",
  parts: "the plan's parts, each with the files it owns",
  depth: "`full` or `light` (light skips the review)",
  hint: "what the user added after the run ended unproved, on a relaunch",
  goal: "the goal",
  notes: "the review notes to apply, on a revision",
  questions: "the question sets, at most 3",
  mode: "the work modes you decided on (a list of mode names; leave out when auto): workflow agents never read the mode themselves",
});

/** Every key `A.<key>` the prelude and one script read, sorted. */
export function argKeys(prelude, script) {
  const keys = new Set();
  for (const text of [prelude, script]) for (const m of String(text ?? "").matchAll(/(?<![\w$.])A\.([A-Za-z_]\w*)/g)) keys.add(m[1]);
  return [...keys].sort();
}

/** The fenced list and the one-line meanings for a script, as the skill text shows them. */
export function argsText(prelude, script) {
  const keys = argKeys(prelude, script);
  const missing = keys.filter((k) => !(k in ARG_DOCS));
  if (missing.length) throw new Error(`workflow args without a description in args-contract.mjs: ${missing.join(", ")}`);
  return { keys, block: keys.join(", "), docs: keys.map((k) => `- \`${k}\`: ${ARG_DOCS[k]}`).join("\n") };
}
