// Paths a shell command writes or deletes. Pure, no deps, ~µs per command.
// Returns { targets: string[] (normalized, relative to the start cwd unless absolute),
//           unknown: bool, reasons: string[] }.
// `unknown` means "may write somewhere this parser can't name": callers ask, or rely on
// the git-diff trust gate. An empty list with unknown=false only covers what the parser
// models (redirects, tee, rm/mv/cp/..., sed/perl -i, dd, output flags).
// From the P0h spike, with its fixes: output flags (-o/-O/--output/--outDir) are unknown,
// BSD `sed -i ''`, sudo/doas unwrapped but unknown, input capped at 64 KB / 200 commands.
import path from 'node:path';
const P = path.posix;
const OPAQUE = new Set(['python','python3','node','ruby','perl','bash','sh','zsh','eval','source','.','xargs','make','npm','npx','pnpm','yarn','bun','deno','go','cargo','php','env','exec','awk','gawk','patch','tar','unzip','rsync','find']);
const KEYWORDS = new Set(['do','then','else','elif','if','while','until','!','{','}','done','fi','esac']);
// Commands known to write nothing beyond their redirects. Any other command name is
// unknown (it may write: formatters, installers, editors, compilers).
const READONLY = new Set(['ls','cat','grep','egrep','fgrep','rg','ag','echo','printf','head','tail','wc','pwd','true','false',':','test','[','[[','diff','cmp','sort','uniq','jq','yq','which','type','whereis','stat','file','du','df','date','whoami','id','uname','hostname','basename','dirname','realpath','readlink','tr','cut','column','nl','rev','seq','sleep','wait','tree','less','more','printenv','ps','pgrep','uptime','free','md5sum','sha1sum','sha256sum','shasum','cksum','base64','xxd','od','hexdump','strings','exit','return','export','unset','set','shift','local','declare','typeset','readonly','read','alias','unalias','hash','history','jobs','umask','cd','pushd','popd','tee','sed','perl']);
// git subcommands that leave the worktree, index and refs alone.
const GIT_READONLY = new Set(['status','diff','log','show','blame','annotate','rev-parse','rev-list','ls-files','ls-tree','ls-remote','cat-file','grep','describe','shortlog','reflog','name-rev','merge-base','for-each-ref','show-ref','count-objects','whatchanged','version','help','var','check-ignore','check-attr','diff-tree','diff-files','diff-index','cherry','range-diff']);

// Lexer: words carry {v: literal or null if dynamic, glob}. Ops: ; && || | & ( ) \n, redirects.
function lex(src) {
  const toks = []; let i = 0; const n = src.length; const heredocs = [];
  while (i < n) {
    const c = src[i];
    if (c === '\n') { toks.push({ op: ';' }); i++; while (heredocs.length) { const d = heredocs.shift(); const re = new RegExp('^\\t*' + d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'm'); const m = re.exec(src.slice(i)); i = m ? i + m.index + m[0].length : n; } continue; }
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
    if (c === '#' ) { while (i < n && src[i] !== '\n') i++; continue; }
    let m = /^(\d*)(>>|>\||&>>|&>|>&|<<<|<<-?|<>|<&|>|<)/.exec(src.slice(i));
    if (m) { i += m[0].length; if (m[2] === '<<' || m[2] === '<<-') { const w = readWord(); if (w) heredocs.push(w.v ?? w.raw); continue; } toks.push({ op: 'redir', fd: m[1], kind: m[2] }); continue; }
    m = /^(&&|\|\||;;|[;|&()])/.exec(src.slice(i));
    if (m) { toks.push({ op: m[1] === '|&' ? '|' : m[1] }); i += m[1].length; continue; }
    const w = readWord(); toks.push(w);
  }
  return toks;
  function readWord() {
    while (src[i] === ' ' || src[i] === '\t') i++;
    let v = '', dyn = false, glob = false, raw = '', subs = [];
    while (i < n && !/[\s;&|()<>]/.test(src[i])) {
      const c = src[i];
      if (c === "'") { const j = src.indexOf("'", i + 1); const e = j < 0 ? n : j; v += src.slice(i + 1, e); raw += src.slice(i + 1, e); i = e + 1; continue; }
      if (c === '"') { i++; while (i < n && src[i] !== '"') { if (src[i] === '\\') { v += src[i + 1]; i += 2; continue; } if (src[i] === '$' || src[i] === '`') { dyn = true; const s = sub(); if (s != null) subs.push(s); continue; } v += src[i]; raw += src[i]; i++; } i++; continue; }
      if (c === '\\') { v += src[i + 1] ?? ''; i += 2; continue; }
      if (c === '$' || c === '`') { dyn = true; const s = sub(); if (s != null) subs.push(s); continue; }
      if (/[*?[]/.test(c)) glob = true;
      if (c === '~' && v === '') dyn = true;
      v += c; raw += c; i++;
    }
    return { v: dyn ? null : v, raw, glob, subs };
  }
  function sub() { // $(...), `...`, ${...}, $VAR ; returns inner command text if command substitution
    if (src[i] === '`') { const j = src.indexOf('`', i + 1); const s = src.slice(i + 1, j < 0 ? n : j); i = (j < 0 ? n : j) + 1; return s; }
    if (src[i + 1] === '(') { let d = 0, j = i + 1; for (; j < n; j++) { if (src[j] === '(') d++; else if (src[j] === ')' && --d === 0) break; } const s = src.slice(i + 2, j); i = j + 1; return s; }
    if (src[i + 1] === '{') { const j = src.indexOf('}', i); i = (j < 0 ? n : j) + 1; return null; }
    i++; while (i < n && /[\w@#?*!$-]/.test(src[i])) { i++; if (!/\w/.test(src[i - 1])) break; } return null;
  }
}

export const WT_LIMITS = Object.freeze({ maxBytes: 64 * 1024, maxCommands: 200 });
const OUTPUT_FLAG = /^(?:-o|-O|--output|--output-file|--outDir|--out-dir|--outdir|--outfile|--out-file|--output-document)(?:=(.*))?$/;

export function writeTargets(command, depth = 0) {
  if (typeof command !== 'string') return { targets: [], unknown: true, reasons: ['not a string'] };
  if (command.length > WT_LIMITS.maxBytes) return { targets: [], unknown: true, reasons: ['command over 64 KB'] };
  if (depth > 8) return { targets: [], unknown: true, reasons: ['nesting too deep'] };
  let simpleCount = 0;
  const out = new Set(), reasons = []; let unknown = false;
  const unk = (r) => { unknown = true; reasons.push(r); };
  const toks = lex(command);
  let cwd = '.'; const cwdStack = [];
  const add = (w, why) => {
    if (!w) return;
    if (w.v == null) return unk(why + ': dynamic path ' + w.raw);
    if (w.glob) return unk(why + ': glob ' + w.v);
    if (/^\/dev\/(null|stdout|stderr|tty|fd\/\d)$/.test(w.v)) return;
    if (cwd == null && !w.v.startsWith('/')) return unk(why + ': relative path after unknown cd');
    out.add(w.v.startsWith('/') ? P.normalize(w.v) : P.normalize(P.join(cwd, w.v)));
  };
  let cmd = []; // words of current simple command
  const flush = () => { if (cmd.length) simple(cmd); cmd = []; };
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.subs) for (const s of t.subs) { const r = writeTargets(s, depth + 1); r.targets.forEach((x) => out.add(x)); if (r.unknown) unk('in $(): ' + r.reasons.join(',')); }
    if (t.op === 'redir') {
      const tgt = toks[++k];
      if (tgt?.subs) for (const s of tgt.subs) { const r = writeTargets(s, depth + 1); if (r.unknown) unk('in $()'); r.targets.forEach((x) => out.add(x)); }
      if (/>/.test(t.kind) && t.kind !== '<>' || t.kind === '<>') { if (t.kind === '>&' && tgt?.v != null && /^\d+$|^-$/.test(tgt.v)) continue; add(tgt, 'redirect'); }
      continue;
    }
    if (t.op === '(') { flush(); cwdStack.push(cwd); continue; }
    if (t.op === ')') { flush(); if (cwdStack.length) cwd = cwdStack.pop(); continue; }
    if (t.op) { flush(); continue; }
    cmd.push(t);
  }
  flush();
  return { targets: [...out], unknown, reasons };

  function simple(words) {
    if (++simpleCount > WT_LIMITS.maxCommands) { if (simpleCount === WT_LIMITS.maxCommands + 1) unk('over 200 commands'); return; }
    while (words.length && (/^\w+=/.test(words[0].raw) || KEYWORDS.has(words[0].v))) words = words.slice(1);
    if (words[0] && ['for','case','select','function'].includes(words[0].v)) return; // VAR=x cmd
    if (!words.length) return;
    let name = words[0].v; if (name == null) return unk('dynamic command');
    name = P.basename(name);
    const args = words.slice(1);
    const nonopt = (from = args) => { const r = []; let end = false; for (const a of from) { if (!end && a.v === '--') { end = true; continue; } if (!end && a.v != null && a.v.startsWith('-') && a.v !== '-') continue; r.push(a); } return r; };
    switch (name) {
      case 'cd': case 'pushd': { const a = nonopt()[0]; if (!a || a.v == null || a.v === '-' ) { cwd = null; return; } if (cwd != null) cwd = a.v.startsWith('/') ? P.normalize(a.v) : P.normalize(P.join(cwd, a.v)); return; }
      case 'popd': cwd = null; return;
      case 'tee': nonopt().forEach((a) => add(a, 'tee')); return;
      // Read-only names with a write mode.
      case 'sort': {
        for (let j = 0; j < args.length; j++) {
          const v = args[j].v;
          if (v == null) { if (/^(?:-o|--output)/.test(args[j].raw)) unk('sort output dynamic'); continue; }
          if (v === '-o' || v === '--output') add(args[++j], 'sort -o');
          else if (v.startsWith('--output=')) add({ ...args[j], v: v.slice(9) }, 'sort -o');
          else if (/^-[a-zA-Z]*o./.test(v) && !v.startsWith('--')) add({ ...args[j], v: v.slice(v.indexOf('o') + 1) }, 'sort -o');
        }
        return;
      }
      case 'uniq': {
        const pos = []; for (let j = 0; j < args.length; j++) { const v = args[j].v; if (['-f', '-s', '-w', '--skip-fields', '--skip-chars', '--check-chars'].includes(v)) { j++; continue; } if (v != null && v.startsWith('-') && v !== '-') continue; pos.push(args[j]); }
        if (pos.length >= 2) add(pos[1], 'uniq output');
        return;
      }
      case 'xxd': {
        const pos = []; for (let j = 0; j < args.length; j++) { const v = args[j].v; if (['-c', '-g', '-l', '-s', '-o', '-n', '-cols', '-len', '-seek', '-name'].includes(v)) { j++; continue; } if (v != null && v.startsWith('-') && v !== '-') continue; pos.push(args[j]); }
        if (pos.length >= 2) add(pos[1], 'xxd output');
        return;
      }
      case 'yq': if (args.some((a) => a.v == null || /^-[a-zA-Z]*i$|^--inplace/.test(a.v))) unk('yq -i edits in place'); return;
      case 'tree': if (args.some((a) => a.v == null || a.v === '-o' || a.v.startsWith('-o'))) unk('tree -o writes a file'); return;
      case 'less': case 'more': if (args.some((a) => a.v == null || /^-[a-zA-Z]*[oO]|^--log-file|^--LOG-FILE/.test(a.v))) unk(name + ' log file'); return;
      case 'history': if (args.some((a) => a.v == null || /^-[a-zA-Z]*[aw]/.test(a.v))) unk('history writes a file'); return;
      case 'base64': if (args.some((a) => a.v == null || /^(?:-o|--output)/.test(a.v))) unk('base64 -o writes a file'); return;
      case 'rm': case 'unlink': case 'rmdir': case 'shred': case 'touch': case 'mkdir': nonopt().forEach((a) => add(a, name)); return;
      case 'truncate': { const r = []; for (let j = 0; j < args.length; j++) { const a = args[j]; if (a.v === '-s' || a.v === '-r' || a.v === '--size' || a.v === '--reference') { j++; continue; } if (a.v?.startsWith('-')) continue; r.push(a); } r.forEach((a) => add(a, 'truncate')); return; }
      case 'cp': case 'mv': case 'install': case 'ln': {
        let tdir = null; const pos = [];
        for (let j = 0; j < args.length; j++) { const a = args[j]; if (a.v === '-t' || a.v === '--target-directory') { tdir = args[++j]; continue; } if (a.v?.startsWith('--target-directory=')) { tdir = { ...a, v: a.v.split('=')[1] }; continue; } if (['-m','--mode','-o','--owner','-g','--group','-S','--suffix'].includes(a.v)) { j++; continue; } if (a.v?.startsWith('-') && a.v !== '-') continue; pos.push(a); }
        const dest = tdir ?? pos.pop(); if (!dest) return;
        if (tdir || pos.length > 1) { if (dest.v == null) return unk(name + ' dest dynamic'); pos.forEach((s) => s.v != null && !s.glob ? add({ ...s, v: P.join(dest.v, P.basename(s.v)) }, name) : unk(name + ' into dir with dynamic source')); }
        else add(dest, name + ' dest');
        if (name === 'mv') pos.forEach((s) => add(s, 'mv source'));
        return;
      }
      case 'dd': args.forEach((a) => { if (a.v == null) return a.raw.startsWith('of=') && unk('dd of dynamic'); if (a.v.startsWith('of=')) add({ ...a, v: a.v.slice(3) }, 'dd'); }); return;
      case 'sed': case 'perl': {
        const inplace = args.some((a) => a.v != null && (/^-[a-zA-Z]*i/.test(a.v) || a.v.startsWith('--in-place')));
        if (!inplace) {
          if (name === 'perl') unk('perl script');
          // sed's own write and execute commands: `w file`, `s/a/b/w file`, `W`, `e`, a -f script.
          else if (args.some((a) => a.v == null || a.v === '-f' || a.v.startsWith('--file') || /(?:^|[;{}\n\d$]|\/[gpIiMm0-9]*)\s*[wWe](?:\s|$)/.test(a.v))) unk('sed script may write or run a command');
          return;
        }
        const files = []; let script = false;
        for (let j = 0; j < args.length; j++) { const a = args[j]; if (a.v === '' && /^-[a-zA-Z]*i$/.test(args[j - 1]?.v ?? '')) continue; /* BSD sed -i '' */ if (a.v === '-e' || a.v === '-f' || a.v === '--expression') { script = true; j++; continue; } if (a.v != null && /^-[a-zA-Z]*e$/.test(a.v)) { script = true; j++; continue; } if (a.v != null && a.v.startsWith('-')) continue; files.push(a); }
        if (!script) files.shift(); // first positional is the script
        files.forEach((a) => add(a, name + ' -i')); return;
      }
      case 'git': {
        let j = 0;
        for (; j < args.length; j++) {
          const v = args[j].v;
          if (v == null) return unk('git: dynamic argument');
          if (v === '-C' || v === '-c' || v === '--git-dir' || v === '--work-tree' || v === '--namespace' || v === '--exec-path' || v === '--config-env') { j++; continue; }
          if (v.startsWith('-')) continue;
          break;
        }
        const sc = args[j]?.v;
        if (!sc) return;
        if (GIT_READONLY.has(sc)) { if (sc === 'diff' || sc === 'log' || sc === 'show') { for (const a of args.slice(j + 1)) if (a.v != null && /^--output(?:=|$)/.test(a.v)) return unk('git ' + sc + ' --output writes a file'); } return; }
        if (sc === 'config' && args.slice(j + 1).some((a) => /^(?:--get|--get-all|--get-regexp|--list|-l)$/.test(a.v ?? '')) && !args.slice(j + 1).some((a) => /^--(?:unset|add|replace|rename|remove|edit)/.test(a.v ?? ''))) return;
        if (sc === 'branch' || sc === 'tag' || sc === 'remote' || sc === 'stash' || sc === 'config' || sc === 'worktree') { const rest = args.slice(j + 1).map((a) => a.v); if (rest.every((v) => v != null && /^(?:-a|-r|-v|-vv|--list|-l|--all|--show-current|--get|--get-all|--get-regexp|list|show)$/.test(v)) && (rest.length || sc !== 'stash')) return; }
        return unk('git ' + sc + ' may write the worktree, index or refs');
      }
      case 'sudo': case 'doas': { unk(name + ' runs as another user'); let j = 1; while (j < words.length && words[j].v?.startsWith('-')) j += ['-u','-g','-C','-D','-h','-p','-U','-r','-t'].includes(words[j].v) ? 2 : 1; return simple(words.slice(j)); }
      case 'time': case 'nice': case 'timeout': case 'command': case 'nohup': return simple(words.slice(name === 'timeout' ? 2 : 1));
    }
    if (!READONLY.has(name)) {
      for (let j = 0; j < args.length; j++) {
        const m = args[j].v == null ? null : OUTPUT_FLAG.exec(args[j].v);
        if (!m) continue;
        unk(name + ' ' + args[j].v.split('=')[0] + ' writes a file');
        const t = m[1] != null ? { ...args[j], v: m[1] } : args[j + 1];
        if (t && t.v != null && !t.v.startsWith('-')) add(t, name + ' output');
      }
    }
    if (OPAQUE.has(name) || !READONLY.has(name)) { const a1 = args[0]?.v; if (args.length === 1 && /^--?(version|help|V)$/.test(a1 ?? '')) return; if (name === 'find' && !args.some((a) => /^-(delete|exec|execdir|ok|fprint)/.test(a.v ?? ''))) return; return unk('opaque executor ' + name); }
  }
}
