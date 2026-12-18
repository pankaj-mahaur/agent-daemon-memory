// `packs skills stats [--days N] [<skill>]`: the usage log, as text (packs-2 plan 4.4). Read-only. Run from the project's folder.
// `packs skills seed <skill> [--replace]` and `packs skills eval [<skill>]`: the trigger eval sets (E2, evalset.mjs, regress.mjs).


const USAGE = "usage: packs skills stats [--days N] [<skill>] | seed <skill> [--replace] | eval [<skill>]";
const show = (t, n = 70) => String(t).replace(/[\p{Cc}\p{Cf}]/gu, " ").slice(0, n);

/** @returns {Promise<number>} exit code */
export async function skillsMain(argv, { out, err, env = process.env, cwd = process.cwd() } = {}) {
  const [sub, ...rest] = argv;
  if (sub === "seed") return seedMain(rest, { out, err, env, cwd });
  if (sub === "eval") return evalMain(rest, { out, err, env, cwd });
  if (sub !== "stats") {
    err(USAGE);
    return 2;
  }
  let days = 90;
  let skill = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--days") {
      days = Number(rest[++i]);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        err("packs skills stats: --days takes a whole number from 1 to 365");
        return 2;
      }
    } else if (!skill && !rest[i].startsWith("-")) skill = rest[i];
    else {
      err(`packs skills stats: unexpected ${JSON.stringify(String(rest[i]).slice(0, 40))}`);
      return 2;
    }
  }
  const { skillStats, renderStats } = await import("./insights.mjs");
  const { safeSkillName } = await import("./log.mjs");
  if (skill && !safeSkillName(skill)) {
    err("packs skills stats: that is not a skill name");
    return 2;
  }
  out(renderStats(await skillStats({ cwd, env, days, skill })));
  return 0;
}

/** The skill named `word` among the ones this project can see, and the others. → { meta, others } | { why } */
async function findSkill(word, { env, cwd }) {
  const { safeSkillName, bareName } = await import("./log.mjs");
  if (!safeSkillName(word)) return { why: "that is not a skill name" };
  const { skillMetas } = await import("../skill-index.mjs");
  const all = skillMetas({ cwd, env });
  const meta = all.find((m) => bareName(m.name) === bareName(word));
  if (!meta) return { why: `no skill named ${show(word, 40)} among the ones this project can see` };
  return { meta, others: all.filter((m) => m.file !== meta.file && bareName(m.name) !== bareName(meta.name)) };
}

async function seedMain(args, { out, err, env, cwd }) {
  let skill = null;
  let replace = false;
  for (const a of args) {
    if (a === "--replace") replace = true;
    else if (!skill && !a.startsWith("-")) skill = a;
    else {
      err(`packs skills seed: unexpected ${JSON.stringify(show(a, 40))}`);
      return 2;
    }
  }
  if (!skill) {
    err("usage: packs skills seed <skill> [--replace]");
    return 2;
  }
  const { packSetting } = await import("../settings.mjs");
  if (packSetting("packs.enabled", { env }) === "off") {
    err("packs skills seed: the packs are switched off (packs.enabled=off)");
    return 1;
  }
  const found = await findSkill(skill, { env, cwd });
  if (found.why) {
    err(`packs skills seed: ${found.why}`);
    return 1;
  }
  const { evalContext, readSet, seedCases, writeSet, casesOf } = await import("./evalset.mjs");
  const { packProjectKey } = await import("../project-key.mjs");
  const { root, mode } = evalContext({ cwd, env });
  const projectKey = packProjectKey(cwd, { create: true, env });
  if (projectKey && mode !== "snippets") (await import("./evalpurge.mjs")).purgeSnippetCases({ root, projectKey });
  if (!projectKey) {
    err("packs skills seed: this folder has no project key (run it from the project's folder)");
    return 1;
  }
  const had = readSet({ root, projectKey, skill: found.meta.name });
  if (had && !replace) {
    err(`packs skills seed: ${found.meta.name} already has a set of ${casesOf(had, { mode: "snippets" }).length} cases (--replace builds it again)`);
    return 1;
  }
  const seeded = seedCases({ meta: found.meta, others: found.others, snippets: mode === "snippets", root, projectKey });
  if (seeded.cases.length < 2) {
    err("packs skills seed: too little trigger text to build cases (the description needs a sentence of 4 or more words, and other skills to compare with)");
    return 1;
  }
  try {
    writeSet({ root, projectKey, skill: found.meta.name, cases: seeded.cases, source: seeded.source });
  } catch (e) {
    err(`packs skills seed: could not write the set (${String(e?.message ?? e).slice(0, 100)})`);
    return 1;
  }
  const n = (f) => seeded.cases.filter(f).length;
  out(`${found.meta.name}: ${seeded.cases.length} cases (${n((c) => c.expect === "fire")} should fire, ${n((c) => c.expect === "skip")} should not), ${n((c) => c.split === "train")} train / ${n((c) => c.split === "test")} test, ${seeded.source}.`);
  out(mode === "snippets" ? "Real prompt snippets from the usage log were used (evolve.log=snippets)." : "Synthetic only: built from skill descriptions, no prompt text was read.");
  out("Kept under the ad root, outside any repository; an export never carries it. The check is a word-overlap proxy, not the host's real triggering.");
  return 0;
}

async function evalMain(args, { out, err, env, cwd }) {
  if (args.length > 1 || args.some((a) => a.startsWith("-"))) {
    err("usage: packs skills eval [<skill>]");
    return 2;
  }
  const { evalContext, effectiveSet, readSet } = await import("./evalset.mjs");
  const { evaluate } = await import("./regress.mjs");
  const { root, projectKey, mode } = evalContext({ cwd, env });
  if (projectKey && mode !== "snippets") (await import("./evalpurge.mjs")).purgeSnippetCases({ root, projectKey });
  const { skillMetas } = await import("../skill-index.mjs");
  const { bareName } = await import("./log.mjs");
  let targets;
  if (args[0]) {
    const found = await findSkill(args[0], { env, cwd });
    if (found.why) {
      err(`packs skills eval: ${found.why}`);
      return 1;
    }
    targets = [found.meta];
  } else {
    targets = skillMetas({ cwd, env }).filter((m) => readSet({ root, projectKey, skill: m.name }));
    if (!targets.length) {
      out("No eval sets yet. `packs skills seed <skill>` builds one; until then a change to a skill is checked against a synthetic set built from its own description.");
      return 0;
    }
  }
  const all = skillMetas({ cwd, env });
  for (const meta of targets) {
    const others = all.filter((m) => m.file !== meta.file && bareName(m.name) !== bareName(meta.name));
    const set = effectiveSet({ root, projectKey, meta, others, mode });
    const e = evaluate(set.cases, meta.tokens);
    out(`${meta.name}: train ${e.train.pass}/${e.train.n}, test ${e.test.pass}/${e.test.n} (${set.stored ? `stored set, ${set.source}` : "synthetic, built now: no stored set"}, ${set.cases.length} cases)`);
    for (const c of set.cases) if (!e.passing.has(c.id)) out(`  fails (${c.expect === "fire" ? "should fire" : "should not fire"}, ${c.split}): ${JSON.stringify(show(c.text))}`);
  }
  return 0;
}
