export const meta = { name: 'iterate-run', description: 'Workflow, started by /{{f}}:iterate: build or fix, verify, review, until the checks pass the bar. Do not call it directly.' }
/* @flows:constants */
/* @flows:prelude */
if (typeof A.task !== 'string' || !A.task) fail('no task')
if (!checks.length) fail('iterate needs at least one exit check')
const bar = A.bar === 'standard' ? 'standard: no critical or high finding' : 'strict: no medium-or-worse finding'

const baseline = await call('tester', ['Baseline: run these checks once and record the failing lines:', ...checks], 'baseline', { snapshot: 'end-0' })
let rounds = 0
let verdict = 'CONTINUE'
let last = ''
let proof = verification('')
let blocked = false
while (rounds < caps.rounds) {
  rounds++
  if (rounds > 1) newRound()
  const start = usage.length
  const room = () => caps.perRound - (usage.length - start)
  await call(builder, [rounds === 1 ? 'Build:' : 'Fix what the last round found:', A.task, A.plan ? 'Plan:\n' + A.plan : '', last], 'build-' + rounds)
  const v = await call('tester', ['Run these checks, compare with the baseline, then snapshot and write the run diff:', ...checks, ...verifyAsk(), 'Baseline:', text(baseline)], 'verify-' + rounds, { snapshot: true })
  proof = await proveRun(v, 'gate-' + rounds)
  // With the memory server up, a verdict that is not a clean pass can never end the loop: the next round is told.
  blocked = notVerified(proof)
  if (room() >= 2) {
    const r = await call('reviewer', ['Lens: correctness. Review the run diff in the meta folder. Bar: ' + bar, ...verifyNote(proof)], 'review-' + rounds)
    last = text(await call('validator', ['Validate these findings. End with CONFIRMED-BLOCKING: <count of confirmed findings at or above the bar>.', text(r)], 'validate-' + rounds))
  }
  if (blocked) last = [last, 'The change is not verified yet:', ...verifyNote(proof)].filter(Boolean).join('\n')
  if (blocking(last) === 0 && !blocked && room() >= 1) {
    verdict = /^\s*STOP\b/.test(text(await call('evaluator', ['Exit bar: ' + bar + ', no new failures against the baseline.', 'Checks:', text(v), ...verifyNote(proof), 'Findings:', last], 'exit-' + rounds))) ? 'STOP' : 'CONTINUE'
    if (verdict === 'STOP') break
  }
}
return done({ rounds, verdict, notVerified: blocked, residual: last, verification: proof })
