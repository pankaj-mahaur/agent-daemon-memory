// `packs skills stats [--days N] [<skill>]`: the usage log, as text (packs-2 plan 4.4). Read-only. Run from the project's folder.


/** @returns {Promise<number>} exit code */
export async function skillsMain(argv, { out, err, env = process.env, cwd = process.cwd() } = {}) {
  const [sub, ...rest] = argv;
  if (sub !== "stats") {
    err(`usage: packs skills stats [--days N] [<skill>]`);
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
