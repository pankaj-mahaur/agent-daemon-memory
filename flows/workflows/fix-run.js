export const meta = { name: 'fix-run', description: 'Workflow, started by /{{f}}:fix after its setup: reproduce, find the cause, fix, check, review once. Do not call it directly.' }
/* @flows:constants */
/* @flows:prelude */
if (typeof A.task !== 'string' || !A.task) fail('no bug report: fix-run takes what is wrong')
if (!checks.length) fail('fix needs at least one check command')
// The shortest path is baseline, reproduce, scout, planner, fix, prove and the verification read: a lower cap would stop after an edit with nothing proved.
if (caps.perRun < 7) fail('the agent cap (' + caps.perRun + ') is below the seven agents this preset needs')
const light = A.depth === 'light'
// What the user added after an unproved end (relaunch with the same run id): it changes only the prompts from there on, so the host replays the earlier agents.
const hint = typeof A.hint === 'string' && A.hint ? ['The user adds: ' + A.hint.slice(0, 2000)] : []
// The run ends unproved rather than patching on: the main thread reports the reason and applies nothing.
const stop = (reason, extra) => done({ state: 'unproved', reason, ...extra })
// A verdict is the LAST line `KEY: value` in a reply and must read exactly `yes`; anything else, or no line, is a no.
const verdict = (v, key) => {
  const all = [...text(v).matchAll(new RegExp('^[ \\t]*' + key + ':[ \\t]*(.*?)[ \\t]*$', 'gim'))]
  return all.length ? all[all.length - 1][1].toLowerCase() : null
}
// The validator's count: the last CONFIRMED-BLOCKING line; null when it is missing or not a number.
const confirmed = (v) => {
  const n = verdict(v, 'CONFIRMED-BLOCKING')
  return n !== null && /^\d+$/.test(n) ? Number(n) : null
}

const baseline = await call('tester', ['Baseline: run these checks once and record the failing lines. Edit nothing:', ...checks], 'baseline', { snapshot: 'end-0' })
if (!shas['end-0']) return stop('no-baseline-snapshot', { baseline: text(baseline) })
const repro = text(await call(builder, ['Reproduce this bug first. Do not fix anything.', A.task, ...hint, 'Write the smallest failing test or command that shows it, run it, and show its output failing. If you cannot make it fail, stop and say what you tried.', 'End with the line REPRODUCED: yes or REPRODUCED: no.'], 'reproduce'))
if (verdict(repro, 'REPRODUCED') !== 'yes') return stop('not-reproduced', { reproduction: repro })

const map = text(await call('scout', ['Map the code this bug touches and how the failing path reaches it. Report the files, the risks, and the checks that cover them.', A.task, 'Reproduction:', repro], 'triage-map'))
const triage = text(await call('planner', ['Find the root cause from the reproduction output and the code you read; you cannot run commands. Walk the ladder cheapest first: services up, data present, cache stale, request correct, code wrong. Consider the boring causes: wrong environment or account, an expired or truncated key, a stale process holding the port, a saved setting overriding the file, a CDN serving the old build. Mark any step that only a command can confirm as UNCONFIRMED and name that command.', 'Rank the hypotheses. For each: what would disprove it, and the cheapest test that does. When two hypotheses on the same line of attack are disproved, take another line.', 'End with ROOT-CAUSE: <one sentence with its evidence>, or ROOT-CAUSE: unknown.', A.task, ...hint, 'Reproduction:', repro, 'Map:', map], 'triage'))
const cause = verdict(triage, 'ROOT-CAUSE') ?? ''
if (cause.length < 20 || /^(?:<|unknown\b|undetermined\b|none\b|n\/a\b|tbd\b|not sure\b)/i.test(cause)) return stop('no-root-cause', { triage })

const fixed = text(await call(builder, ['First confirm the root cause named below with a command, then fix it with the smallest change. If your evidence does not hold, change nothing and stop. Add a regression test that fails before your fix and passes after it. Never loosen a security or validation check, and never swallow the error. When the fix needs a schema, dependency or deploy-config change, write it in the files, run nothing against a live system, and name it first in your report.', triage, 'Reproduction:', repro, 'End with the line FIXED: yes or FIXED: no, and say why when it is no.'], 'fix'))
if (verdict(fixed, 'FIXED') !== 'yes') return stop('cause-not-confirmed', { triage, fix: fixed })
const proof = await call('tester', ['Run the reproduction and these checks, compare with the baseline, then snapshot and write the run diff:', ...checks, ...verifyAsk(), 'Baseline:', text(baseline), 'Reproduction:', repro, 'End with PROVED: yes only if the reproduction now passes and there are no new failures against the baseline; otherwise PROVED: no.'], 'prove', { snapshot: true })
if (verdict(proof, 'PROVED') !== 'yes') return stop('not-proved', { proof: text(proof) })

// With the memory server up, anything but a clean pass from the engine's own record is not proved: the run ends unproved and says so.
const proofV = await proveRun(proof, 'gate')
if (notVerified(proofV)) return stop('not-verified', { proved: false, proof: text(proof), verification: proofV })
let residual = ''
let open = 0
// The review needs two more agents: with a lowered cap it is skipped and the result says so, never started and cut off.
const reviewed = !light && caps.perRun - usage.length >= 2
if (reviewed) {
  const found = text(await call('reviewer', ['Lens: the fix against the root cause. Review the run diff in the meta folder.', 'Also list, without fixing anything, other places in the code with the same pattern.', ...verifyNote(proofV), 'Root cause:', triage], 'review-1'))
  residual = text(await call('validator', ['Validate these findings. End with CONFIRMED-BLOCKING: <count of confirmed critical and high>.', found], 'validate-1'))
  const n = confirmed(residual)
  if (n === null) return stop('validator-silent', { triage, verified: text(proof), findings: found })
  open = n
}
return done({ state: 'done', rootCause: triage, proved: true, reviewed, open, residual, verified: text(proof), verification: proofV })
