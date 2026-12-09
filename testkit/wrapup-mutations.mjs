// The guards of the session-end loop and the mutation that removes each (test/wrapup-guard.test.mjs).
// `from` must occur exactly once in `file` (under src/); `to` replaces it in a COPY of src/. The probe
// (testkit/wrapup-probe.mjs) then runs `scenario` and must print `bad` for the mutated copy and `good`
// for the real tree: so each guard has a test that fails when the guard is removed. `from` and `to` may be
// arrays (a guard with a second line of defence behind it is removed in both places).

const C = (guard, scenario, file, from, to, bad, good) => ({ guard, scenario, file, from, to, bad, good });

export const CASES = [
  C("the review token gate in apply.mjs", "gate", "wrapup/apply.mjs", "if (!isReviewToken(token)) throw new Refused(", "if (false) throw new Refused(", { applied: true }, { applied: false }),
  C("the base-hash check on a file the user edited (and the re-hash behind it)", "base", "wrapup/apply.mjs", ['if (sha256(before) !== p.base_sha256) return { ok: false, why: "you edited this file since the proposal", outdated: true };', "if (now === null || sha256(now) !== expectSha) {"], ["", "if (false) {"], { applied: true }, { applied: false }),
  C("the refused-path allowlist", "allowlist", "wrapup/kinds.mjs", "export const refusedPath = (rel) => REFUSED_PATH.some(", "export const refusedPath = (rel) => false && REFUSED_PATH.some(", { applied: true }, { applied: false }),
  C("the injection screens (prompt screen and learning screen)", "screen", "wrapup/screen.mjs", ['for (const f of screenPrompt(joined, { userWords: false }).flags) if (f !== "secret") flags.push(', "for (const r of screenLearning({ text: joined }).reasons) flags.push("], ['for (const f of []) if (f !== "secret") flags.push(', "for (const r of []) flags.push("], { flagged: false }, { flagged: true }),
  C("the record signature check", "sig", "wrapup/apply.mjs", 'if (!verifyRecord(p)) return { ok: false, why: "the record wasn\'t made by this install\'s wrap-up (its signature doesn\'t match): reject it" };', "", { applied: true }, { applied: false }),
  C("the recomputed-diff check", "diff", "wrapup/apply.mjs", "if (d.text !== p.diff) {", "if (false) {", { applied: true }, { applied: false }),
  C("the writeInside real-path guard (a skill link out, correct base hash)", "realpath-skill", "wrapup/apply.mjs", 'if (!inside(realRoot, realOrResolved(target))) throw new Refused("outside the allowed folder", "OUTSIDE");', 'if (false) throw new Refused("outside the allowed folder", "OUTSIDE");', { applied: true }, { applied: false }),
  C("the real-path docs check (a docs link to .claude/commands)", "realpath-docs", "wrapup/docs.mjs", "if (!realRootDoc && !realUnderDocs) return {", "if (false) return {", { applied: true }, { applied: false }),
  C("submit's mode-off gate", "submit-off", "wrapup/submit.mjs", 'if (effectiveMode({ env }) === "off" && state?.status !== "typed") return fail(', "if (false) return fail(", { stored: true }, { stored: false }),
  C("the 8-per-session count in state", "cap", "wrapup/submit.mjs", "const room = MAX_PER_SESSION - (state.submitted ?? 0);", "const room = MAX_PER_SESSION;", { stored: 9 }, { stored: 8 }),
  C("one answer per open brief", "openbrief", "wrapup/submit.mjs", "if (!state || state.brief_open !== brief.id) return fail(", "if (false) return fail(", { stored: 2 }, { stored: 1 }),
  C("the skill-powers flag", "skillrisk", "wrapup/screen.mjs", "for (const r of skillRisks(p)) flags.push(", "for (const r of []) flags.push(", { flagged: false }, { flagged: true }),
  C("the bare carriage return flag", "lonecr", "wrapup/screen.mjs", "if (texts(p).some(hasLoneCR)) flags.push(", "if (false) flags.push(", { flagged: false }, { flagged: true }),
  C("the end phrase must be a whole clause", "endphrase", "wrapup/phrases.mjs", "const hit = clauseIsEnd(c);", "const hit = END_PHRASES.find((ph) => c.includes(ph));", { fired: 5 }, { fired: 0 }),
  C("the exclude check on the lower-cased path", "exclude", "wrapup/config.mjs", ".map((x) => x.toLowerCase());", ".map((x) => x);", { stored: true }, { stored: false }),
  C("the exclude check on a fully normalised path (dot segments; in submit's target and in the check)", "exclude-dots", ["wrapup/config.mjs", "wrapup/docs.mjs"], ['.filter((x) => x !== "." && x !== "")', '.filter((x) => x !== "." && x !== "")'], ['.filter((x) => x !== "")', '.filter((x) => x !== "")'], { stored: true }, { stored: false }),
  C("the undo path allowlist", "undo", "wrapup/apply.mjs", "if (!root) return { ok: false, why:", "if (false) return { ok: false, why:", { removed: true }, { removed: false }),
  C("the re-hash just before the rename", "rehash", "wrapup/apply.mjs", "if (now === null || sha256(now) !== expectSha) {", "if (false) {", { clobbered: true }, { clobbered: false }),
  C("the per-proposal lock", "lock", "wrapup/apply.mjs", 'if (!release) return { ok: false, why: "another review is applying it right now" };', "", { applied: true }, { applied: false }),
  C("no colon in a doc path", "colon", "wrapup/docs.mjs", "/[\\0:]/.test(rel)", "/[\\0]/.test(rel)", { applied: true }, { applied: false }),
  C("undo removes only the folders the proposal made", "dirs", "wrapup/apply.mjs", "while (!fs.existsSync(d) && d !== path.dirname(d)) {", "while (d !== path.dirname(d) && d !== path.resolve(process.env.HOME)) {", { keepGone: true }, { keepGone: false }),
  C("evidence quotes need 15 characters", "evidence", "wrapup/submit.mjs", "const quotes = p.evidence.filter((q) => q.length >= MIN_QUOTE);", "const quotes = p.evidence;", { flagged: false }, { flagged: true }),
  C("the brief refuses when two sessions are active", "ambig", "wrapup/tools.mjs", 'if (active.length > 1 && !last) return "wrapup_brief: more than one', 'if (false) return "wrapup_brief: more than one', { refused: false }, { refused: true }),
  C("the wrap-up waits while another Stop step's block is pending", "verify-pending", "wrapup/hooks.mjs", 'if (otherBlockPending(sid, "wrapup-stop", now)) return none;', "", { blocked: true }, { blocked: false }),
  C("a deleted settings file reads as offer", "config-missing", "wrapup/config.mjs", 'return everRan({ env }) ? { mode: "offer"', 'return false ? { mode: "offer"', { widened: true }, { widened: false }),
  C("the generated-prompt check matches the whole reason", "generated", "hooks/generated-prompts.mjs", "WRAPUP_REASON_RE.test(unlabelled.trim())", "unlabelled.startsWith(WRAPUP_REASON_PREFIX)", { generated: true }, { generated: false }),
];
