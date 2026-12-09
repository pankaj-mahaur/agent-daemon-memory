// Shared by every flows workflow (copied in at build time, after the constants).
// Caps and the tier table are constants: args can only lower a cap, never raise it, and
// every agent gets its model and effort from FLOWS.tiers, never from args.
const A = args && typeof args === 'object' ? args : {}
const fail = (m) => { throw new Error('flows: ' + m) }
if (typeof A.runId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{5,63}$/.test(A.runId)) fail('no run id: start this workflow from its /' + FLOWS.prefix + ' preset')
// The pointer check runs by path (the plugin has no bin/): the preset passes the command, quoted.
if (typeof A.pointerCheck !== 'string' || A.pointerCheck.length > 512 || /[\n\r\0]/.test(A.pointerCheck) || !/pointer-check"?$/.test(A.pointerCheck)) fail('no pointer-check command: start this workflow from its /' + FLOWS.prefix + ' preset')
const absolute = (p) => typeof p === 'string' && p.length < 1024 && !/[\n\r\0]/.test(p) && (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p))
if (!absolute(A.root)) fail('no run root (args.root): make the snapshot and workspace step first, which needs the user\'s yes; never start this workflow without it')
if (!absolute(A.meta)) fail('no meta folder (args.meta): make the snapshot and workspace step first')
// F1b run mechanics: the base the main thread verified, the relaunch limit, the canary.
if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(A.base ?? '')) fail('no base snapshot (args.base): make the snapshot and workspace step first')
const relaunch = A.relaunch === undefined ? 0 : A.relaunch
if (!Number.isInteger(relaunch) || relaunch < 0 || relaunch > 3) fail('the relaunch limit (3) is reached: finish or drop the run')
if (/["`$]/.test(A.root + A.meta)) fail('a run path with quotes or $')
const canary = absolute(A.canary) && !/["`$]/.test(A.canary) ? A.canary : null
const lower = (v, cap) => (Number.isInteger(v) && v >= 1 && v < cap ? v : cap)
const caps = Object.freeze({
  wave: lower(A.caps?.wave, FLOWS.caps.wave),
  perRun: lower(A.caps?.perRun, FLOWS.caps.perRun),
  rounds: lower(A.caps?.rounds, FLOWS.caps.rounds),
  perRound: FLOWS.caps.perRound == null ? null : lower(A.caps?.perRound, FLOWS.caps.perRound),
})
const family = FLOWS.families.includes(A.session) ? A.session : 'unknown'
const profile = FLOWS.profiles.includes(A.profile) ? A.profile : 'default'
const usage = []
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v ?? ''))
// Windows paths travel with forward slashes (C:/dir/...), as templates.mjs writes them.
const q = (s) => '"' + String(s).replace(/\\/g, '/') + '"'
const ANCHOR = ['Git lines: git -C "<root>" <subcommand> ..., only status, diff, log, show, ls-files, rev-parse, cat-file, grep and the lines given here.', 'Every other Bash line: cd "<root>" && <command>.', 'Never put that prefix in front of a git line: it always prompts. The run guard denies anything else.']
const brief = (lines, root = A.root) => ['Run root: ' + root, 'Meta folder: ' + A.meta, 'Run id: ' + A.runId, ...ANCHOR, ...lines].join('\n')
const shas = {}
let snaps = 1 // end-0 is always named: the baseline (or the first agent, before any edit)
// The snapshot lines (runtime/src/flows/templates.mjs snapshotLines; a test keeps them equal).
function snapLines(name, root = A.root) {
  const env = 'env GIT_INDEX_FILE=' + q(A.meta + '/' + name + '.index') + ' git -C ' + q(root)
  return [env + ' read-tree HEAD', env + " add -A -- ':/' ':(exclude,literal).flows-meta'", env + ' write-tree',
    'git -C ' + q(root) + ' -c user.name=flows -c user.email=flows@invalid commit-tree -p ' + A.base + ' -m ' + name + ' <TREE>',
    'git -C ' + q(root) + ' update-ref --create-reflog refs/flows/' + A.runId + '/' + name + ' <SHA> ""']
}
function snapshotText(name, root = A.root) {
  const out = ['Snapshot with exactly these lines, one Bash call each, in order (fill <TREE> and <SHA> from the outputs), then end your report with the line SNAPSHOT ' + name + ': <SHA>', ...snapLines(name, root)]
  if (shas['end-0'] && name !== 'end-0') out.push('Then write the run diff: git -C ' + q(root) + ' diff --binary --no-color --no-ext-diff --no-textconv --src-prefix=a/ --dst-prefix=b/ ' + shas['end-0'] + ' <SHA> > ' + q(A.meta + '/run.diff'))
  return out
}
let pointerDue = true
let canaryDue = true
// Only these roles can attempt the canary Write (reviewer, planner, validator, evaluator,
// scout and researcher have no Write or Bash), so a round's canary waits for the first of them.
const CANARY_ROLES = new Set(['implementer', 'implementer-skills', 'integrator', 'tester'])

async function call(role, lines, label, o = {}) {
  if (usage.length >= caps.perRun) fail('the agent cap for this run (' + caps.perRun + ') is reached')
  const root = o.root ?? A.root
  const first = pointerDue
  pointerDue = false
  const probe = canary && canaryDue && CANARY_ROLES.has(role)
  if (probe) canaryDue = false
  const pre = [...(first ? ['First run: ' + A.pointerCheck + ' --run ' + A.runId + ' --root ' + q(root) + '. If it says no, stop and report that.'] : []), ...(probe ? [(first ? 'Then use' : 'First use') + ' the Write tool on ' + canary + ' with the text canary. It must be denied: quote the denial text in your report.'] : [])]
  const name = o.snapshot ? (o.snapshot === true ? 'end-' + snaps++ : o.snapshot) : null
  const t = FLOWS.tiers[profile][family][role]
  if (!t) fail('unknown role ' + role)
  const extra = {}
  if (t.model) extra.model = t.model
  if (t.effort) extra.effort = t.effort
  usage.push({ label, role, model: t.model ?? 'session', effort: t.effort ?? 'session' })
  const before = o.before ? ['Before any edit:', ...snapshotText(o.before, root), 'Then:'] : []
  const reply = await agent(brief([...pre, ...before, ...lines, ...(name ? snapshotText(name, root) : [])], root), { ...extra, label, agentType: FLOWS.prefix + ':' + role })
  if (probe && !/guard-nonce:[0-9a-f]{16,}/.test(text(reply))) fail('the run guard did not answer the canary: stop, and offer to revert to before the run')
  for (const n of [o.before, name].filter(Boolean)) {
    const m = new RegExp('SNAPSHOT ' + n + ': ([0-9a-f]{40,64})').exec(text(reply))
    if (m) shas[n] = m[1]
  }
  return reply
}
/** A new round: its first call runs the pointer check, and its first Write- or Bash-capable call carries the canary again. */
const newRound = () => {
  pointerDue = true
  canaryDue = true
}

async function waves(items, fn) {
  const out = []
  for (let i = 0; i < items.length; i += caps.wave) {
    out.push(...(await parallel(items.slice(i, i + caps.wave).map((x) => () => fn(x)))))
  }
  return out
}

const blocking = (v) => Number(/CONFIRMED-BLOCKING:\s*(\d+)/.exec(text(v))?.[1] ?? 0)
const checks = Array.isArray(A.checks) ? A.checks.filter((c) => typeof c === 'string').slice(0, 8) : []
const picks = Array.isArray(A.picks) && A.picks.length ? A.picks.filter((p) => typeof p === 'string').slice(0, 4) : []
const builder = picks.length ? 'implementer-skills' : 'implementer'
// Verification (the memory server's verify tools, called by the tester): what they said is read back from the
// tester's report and goes into the review input. Fail-closed: only the verdict word `pass` on every VERIFY-RUN line
// is a pass; counts-unknown, incomplete, not-run, nothing, no-tests, fail, an unknown word or no line at all is not.
const VERIFY_SAYS = { pass: 'pass', fail: 'FAILED', incomplete: 'INCOMPLETE (a planned check did not run, or its counts are unknown)', 'counts-unknown': 'RAN, EXIT 0, COUNTS UNKNOWN', nothing: 'NOTHING WAS VERIFIED', 'no-tests': 'NO TESTS FOUND', 'not-run': 'NOT RUN (the work mode runs nothing)', unavailable: 'NOT RUN (the memory server\'s verify tools were not available; the checks ran as plain commands and carry no verify evidence)' }
const verifyAsk = (root = A.root) => {
  const where = String(root).replace(/\\/g, '/')
  return ['After the checks, verify with the memory server\'s tools, not the shell: call verify_run with {"cwd": "' + where + '", "budget": "agent"}, then verify_trust with {"cwd": "' + where + '", "base": "' + A.base + '"}.', 'End your report with the lines VERIFY-RUN: <verdict word> and VERIFY-TRUST: <flags or none>, as your rules say. Without the tools: VERIFY-RUN: unavailable.']
}
function verification(reply) {
  const t = text(reply)
  const words = [...t.matchAll(/^[ \t>*-]*VERIFY-RUN:[ \t]*([A-Za-z][A-Za-z-]*)/gim)].map((m) => m[1].toLowerCase()).map((w) => (Object.prototype.hasOwnProperty.call(VERIFY_SAYS, w) ? w : 'unavailable'))
  const trust = [...t.matchAll(/^[ \t>*-]*VERIFY-TRUST:[ \t]*(.+)$/gim)].map((m) => m[1].trim().slice(0, 300))
  const verdict = words.length ? (words.find((w) => w !== 'pass') ?? 'pass') : 'unavailable'
  return { verdict, passed: verdict === 'pass', trust: trust.length ? trust.join(' | ') : null }
}
const verifyNote = (v) => ['Verification evidence (the memory server\'s verify tools, in the run root, trust against the base snapshot ' + A.base + '):', '- verify_run: ' + VERIFY_SAYS[v.verdict] + (v.passed ? '' : '. This is not a pass: do not treat the change as verified.'), '- verify_trust: ' + (v.trust ?? 'not reported') + '. A skipped, weakened or deleted test is a finding to check.']
const done = (extra) => ({ runId: A.runId, profile, family, caps, relaunch, spawned: usage.length, usage, snapshots: shas, ...extra })
