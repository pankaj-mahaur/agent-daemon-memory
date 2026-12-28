// The delete block (hooks/delete-block.mjs): one table of calls that must be denied and calls that must pass.
// H is the home folder of the table; a second pass runs links on a real temp home.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deleteBlock } from "../src/hooks/delete-block.mjs";

const none = () => {
  throw new Error("ENOENT");
};
const H = "/home/me";
const W = "C:\\Users\\me";
const judge = (tool_name, tool_input, { cwd = `${H}/work/app`, home = H, ...o } = {}) => deleteBlock({ tool_name, tool_input, cwd }, { home, platform: "linux", env: {}, realpath: none, readFile: none, ...o });
const sh = (command, o) => judge("Bash", { command }, o);
const win = { platform: "win32", home: W, cwd: `${W}\\work\\app` };

const DENY = [
  // the folder, folders above it, every home spelling
  "rm -rf ~/.claude",
  "rm -rf ~/.claude/",
  'rm -rf "$HOME/.claude"',
  "rm -rf ${HOME}/.claude",
  "rm -rf ${CLAUDE_CONFIG_DIR:-$HOME/.claude}",
  "rm -rf /home/me/.claude",
  "rm -rf /home/me/work/../.claude",
  "rm -rf ../../.claude",
  "rm -rf ~",
  "rm -rf /home/me/",
  "rm -rf /home",
  "rm -rf /",
  "rm -rf /*",
  "rm -rf ~/*",
  "sudo rm -rf ~/.claude",
  "\\rm -r ~/.claude",
  "/bin/rm -r ~/.claude",
  "env X=1 rm -rf ~/.claude",
  "cd /tmp && ls; rm -rf ~/.claude || true",
  "rmdir ~/.claude",
  // what the folder holds
  "rm ~/.claude/settings.json",
  "rm -f ~/.claude/settings.local.json",
  "rm ~/.claude/settings.dev.json",
  "rm ~/.claude/CLAUDE.md",
  "unlink ~/.claude/CLAUDE.md",
  "shred -u ~/.claude/settings.json",
  "rm -rf ~/.claude/projects",
  "rm -rf ~/.claude/projects/",
  "rm -rf ~/.claude/projects/*",
  "rm -rf ~/.claude/skills/*",
  "rm -rf ~/.claude/{skills,projects}",
  "rm -rf ~/.claude/*",
  "rm -rf ~/.cl*",
  "rm -rf ~/.claude/s*",
  "rm -rf ~/.claude/**",
  "rm ~/.claude.json",
  // the memory folder
  "rm -rf ~/.agent-daemon",
  "rm -rf ~/.agent-daemon/*",
  "rm ~/.agent-daemon/episodic.db",
  "rm ~/.agent-daemon/episodic.db*",
  "rm -rf ~/.agent-daemon/memory",
  "rm ~/.agent-daemon/memory/wrapup.key",
  "rm ~/.agent-daemon/memory/*.key",
  // a cd first, another shell, a variable, a loop
  "cd ~/.claude && rm -rf *",
  "cd ~ && rm -rf .claude",
  "cd && rm -rf .claude",
  "cd ~/.claude; rm settings.json",
  "cd ~/.claude/skills && rm -rf ./*",
  "cd ~/.claude/skills/x && rm -rf ../../projects",
  "pushd ~/.agent-daemon && rm -f episodic.db",
  "sh -c 'rm -rf ~/.claude'",
  'bash -lc "cd ~/.claude && rm -rf skills"',
  "(cd ~/.claude && rm -rf projects)",
  "D=~/.claude; rm -rf $D",
  'export DIR="$HOME/.claude"\nrm -rf "$DIR/skills"',
  "for d in ~/.claude ~/.codex; do rm -rf $d; done",
  "echo ~/.claude | xargs rm -rf",
  // moved away
  "mv ~/.claude ~/.claude.bak",
  "mv ~/.claude/settings.json /tmp/",
  "mv ~/.claude/skills ~/.claude/projects /tmp/x",
  "mv -t /tmp ~/.claude/CLAUDE.md",
  "mv ~/.agent-daemon /tmp/ad",
  // find
  "find ~/.claude -delete",
  "find ~/.claude/projects -mindepth 1 -delete",
  "find ~/.claude/projects -type f -delete",
  "find ~/.claude -name settings.json -delete",
  "find ~ -name '.claude' -exec rm -rf {} +",
  "find ~/.claude -mtime +30 -delete",
  "find ~/.claude ! -name '*.md' -delete",
  "find ~/.agent-daemon -name '*.db' -delete",
  "find ~/.claude -type f | xargs rm",
  "cd ~/.claude && find . -type f -exec rm {} \\;",
  // emptied
  "> ~/.claude/settings.json",
  ": > ~/.claude/CLAUDE.md",
  "cd ~/.claude && true > settings.json",
  "echo -n > ~/.claude/settings.json",
  "echo '' > ~/.claude.json",
  "cat /dev/null > ~/.claude/settings.json",
  "cp /dev/null ~/.claude/settings.json",
  "truncate -s 0 ~/.claude/settings.json",
  "truncate --size=0 ~/.agent-daemon/episodic.db",
  "echo x > ~/.agent-daemon/episodic.db",
  "dd if=/dev/zero of=~/.agent-daemon/memory/wrapup.key",
  "jq '.model=\"opus\"' ~/.claude/settings.json > ~/.claude/settings.json",
  "cat ~/.claude/CLAUDE.md | sed s/a/b/ > ~/.claude/CLAUDE.md",
  // a sync or a clean that wipes it, and a script on the line
  "rsync -a --delete /tmp/empty/ ~/.claude/",
  "git -C ~/.claude clean -fdx",
  "cd ~/.claude && git clean -xdf",
  "git -C ~/.claude rm -r skills",
  "python3 -c \"import shutil,os; shutil.rmtree(os.path.expanduser('~/.claude'))\"",
  "node -e \"fs.rmSync(path.join(os.homedir(), '.claude'), { recursive: true })\"",
  "python3 - <<'EOF'\nfrom pathlib import Path\nimport shutil\nshutil.rmtree(Path.home() / '.agent-daemon')\nEOF",
];

const PASS = [
  // reading, listing, copying out
  "ls -la ~/.claude",
  "cat ~/.claude/settings.json",
  "du -sh ~/.claude ~/.agent-daemon",
  "cp -r ~/.claude /tmp/claude-backup",
  "cp ~/.claude/settings.json ~/.claude/settings.json.bak",
  "tar czf /tmp/c.tgz ~/.claude",
  "grep -rn 'rm -rf' ~/.claude/skills",
  "find ~/.claude -name '*.json'",
  "find ~/.claude -type f -exec grep -l foo {} +",
  // ordinary edits of the settings
  "jq '.model=\"opus\"' ~/.claude/settings.json > /tmp/s.json && mv /tmp/s.json ~/.claude/settings.json",
  "cat > ~/.claude/settings.json <<'EOF'\n{ \"model\": \"opus\" }\nEOF",
  "echo '{}' > ~/.claude/settings.json",
  "{ echo a; echo b; } > ~/.claude/CLAUDE.md",
  "for x in a b; do echo $x; done > ~/.claude/CLAUDE.md",
  "echo '- a rule' >> ~/.claude/CLAUDE.md",
  "sed -i 's/a/b/' ~/.claude/CLAUDE.md",
  "cp new.json ~/.claude/settings.json",
  "rm ~/.claude/settings.json.bak",
  "python3 -c \"import json; json.load(open('/home/me/.claude/settings.json'))\"",
  "node -e \"fs.rmSync('/tmp/x'); fs.readFileSync('/home/me/.claude/settings.json')\"",
  // one project, one skill, caches
  "rm -rf ~/.claude/projects/-home-me-work-app",
  "rm -rf ~/.claude/projects/-home-me-work-*",
  "rm ~/.claude/projects/-home-me-work-app/*.jsonl",
  "rm -rf ~/.claude/skills/old-skill",
  "rm -rf ~/.claude/skills/{old,older}",
  "cd ~/.claude/skills && rm -rf old-skill",
  "cd ~/.claude/skills/old-skill && rm -rf *",
  "mv ~/.claude/skills/a ~/.claude/skills/b",
  "mv ./my-skill ~/.claude/skills",
  "rm -rf ~/.claude/plugins/cache ~/.claude/todos",
  "find ~/.claude/projects -name '*.jsonl' -mtime +30 -delete",
  "find ~/.claude/projects -mtime +90 -delete",
  "find ~/.claude/skills -name .DS_Store -delete",
  "rm -rf ~/.agent-daemon/worktrees/x",
  "rm ~/.agent-daemon/hooks/hook.log",
  "rsync -a --delete ./skills/mine/ ~/.claude/skills/mine/",
  // git, and text that only mentions it
  "git commit -m 'never rm -rf ~/.claude again'",
  "git commit -F - <<'EOF'\nfix: stop rm -rf ~/.claude\nEOF",
  "git -C ~/.claude status",
  "git -C ~/.claude rm --cached settings.local.json",
  "git -C ~/.claude rm -r skills/old",
  "git clean -fdx",
  "git clean -fdn ~/.claude",
  "git log --all -- ~/.claude > /dev/null 2>&1",
  "echo 'rm -rf ~/.claude'",
  "cat > notes.md <<'EOF'\nrm -rf ~/.claude\n> ~/.claude/settings.json\nEOF",
  "grep -c 'rm -rf ~/.agent-daemon' README.md # rm -rf ~/.claude",
  // the project's own folders and builds
  "rm -rf .claude",
  "rm -rf node_modules dist && npm ci && npm run build",
  "rm -rf ./projects ./skills settings.json CLAUDE.md",
  "cd packages/app && rm -rf *",
  "find . -name '*.log' -delete",
  "find ~ -name node_modules -prune -exec rm -rf {} +",
  "find . -type f -delete",
  "rm -rf /tmp/*",
  "npm test > .tmp/out.txt 2>&1; rm .tmp/out.txt",
  "> out.log",
  // a cd in a subshell, or in another shell, is over when it ends
  "(cd ~/.claude && ls); rm -rf *",
  "bash -c 'cd ~/.claude && ls'; rm -rf skills",
  "X=$(cd ~/.claude && pwd); rm -rf projects",
  // a sandbox home of the line's own
  "export HOME=/tmp/h; rm -rf ~/.claude",
  "HOME=$(mktemp -d)\nrm -rf $HOME/.claude",
  // what it can't read passes
  "rm -rf $UNKNOWN/x",
  "rm -rf \"$(some-tool --dir)\"",
  "ssh box 'rm -rf ~/.claude'",
  "docker run --rm img rm -rf /root/.claude",
  "bash cleanup.sh",
  "D=/tmp/a; rm -rf $D; D=~/.claude; ls $D",
];

test("must deny: shell lines", () => {
  const missed = DENY.filter((c) => !sh(c));
  assert.deepEqual(missed, []);
});

test("must pass: shell lines", () => {
  const wrong = PASS.filter((c) => sh(c)).map((c) => `${c}  →  ${sh(c).target}`);
  assert.deepEqual(wrong, []);
});

test("Windows: PowerShell, cmd and Git Bash", () => {
  const ps = (command) => judge("PowerShell", { command }, win);
  const deny = [
    "Remove-Item -Recurse -Force $env:USERPROFILE\\.claude",
    "Remove-Item ~\\.claude -Recurse",
    "ri -r -fo C:\\Users\\ME\\.Claude",
    "rm -Recurse -Force \"$HOME/.claude\"",
    "Remove-Item -LiteralPath \"C:\\Users\\me\\.claude\\settings.json\"",
    "Remove-Item -Recurse (Join-Path $HOME '.claude')",
    "$p = \"$env:USERPROFILE\\.agent-daemon\"; Remove-Item -Path $p -Recurse",
    "Set-Location $HOME; Remove-Item .claude -Recurse",
    "Get-ChildItem ~\\.claude | Remove-Item -Recurse -Force",
    "Move-Item ~\\.claude C:\\old",
    "Rename-Item -Path ~\\.claude -NewName claude-old",
    "Clear-Content ~\\.claude\\settings.json",
    "Set-Content ~\\.claude\\CLAUDE.md ''",
    "$null > ~\\.claude\\settings.json",
    "[IO.Directory]::Delete(\"C:\\Users\\me\\.claude\", $true)",
    "cmd /c rd /s /q %USERPROFILE%\\.claude",
    "Remove-Item C:\\Users -Recurse",
    "Remove-Item ~\\.claude\\projects\\* -Recurse",
  ];
  assert.deepEqual(deny.filter((c) => !ps(c)), []);
  const pass = [
    "Remove-Item -Recurse -Force .\\dist",
    "Remove-Item -Recurse ~\\.claude\\skills\\old",
    "Remove-Item ~\\.claude\\projects\\C--work-app -Recurse",
    "Remove-Item ~\\.claude -Recurse -WhatIf",
    "Get-Content ~\\.claude\\settings.json | Select-String rm",
    "Get-ChildItem ~\\.claude -Filter *.bak | Remove-Item",
    "Set-Content ~\\.claude\\CLAUDE.md 'be short'",
    "$json | Set-Content ~\\.claude\\settings.json",
    "Copy-Item ~\\.claude C:\\backup -Recurse",
    "Move-Item .\\s.json ~\\.claude\\settings.json -Force",
    "Remove-Item .claude -Recurse",
  ];
  assert.deepEqual(pass.filter((c) => ps(c)), []);
  for (const c of ["rm -rf /c/Users/me/.claude", 'rm -rf "C:\\Users\\me\\.claude"', "rm -rf ~/.claude", 'cmd.exe /c "del /q C:\\Users\\me\\.claude\\settings.json"']) assert.ok(judge("Bash", { command: c }, win), c);
  for (const c of ["rm -rf /c/Users/me/.claude/skills/old", "rm -rf /d/work/.claude"]) assert.equal(judge("Bash", { command: c }, win), null, c);
});

test("the file tools: a delete, a move away or an empty write is denied, an edit passes", () => {
  const text = "# mine\nkeep\n";
  const o = { readFile: () => text };
  const S = `${H}/.claude/settings.json`;
  const M = `${H}/.claude/CLAUDE.md`;
  assert.ok(judge("Write", { file_path: S, content: "" }, o));
  assert.ok(judge("Write", { file_path: "~/.claude.json", content: " \n" }, o));
  assert.ok(judge("Write", { file_path: `${H}/.agent-daemon/episodic.db`, content: "x" }, o));
  assert.ok(judge("Edit", { file_path: M, old_string: text, new_string: "" }, o));
  assert.ok(judge("apply_patch", { command: `*** Begin Patch\n*** Delete File: ${M}\n*** End Patch` }, { ...o, host: "codex" }));
  assert.ok(judge("apply_patch", { command: `*** Begin Patch\n*** Update File: ${S}\n*** Move to: /tmp/s.json\n*** End Patch` }, { ...o, host: "codex" }));
  assert.ok(judge("Bash", { command: `apply_patch <<'EOF'\n*** Begin Patch\n*** Delete File: ${S}\n*** End Patch\nEOF` }, { ...o, host: "codex" }));
  assert.ok(judge("Write", { file_path: `${W}\\.claude\\settings.json`, content: "" }, win));

  assert.equal(judge("Write", { file_path: S, content: "{}" }, o), null);
  assert.equal(judge("Edit", { file_path: S, old_string: "a", new_string: "b" }, o), null);
  assert.equal(judge("Edit", { file_path: M, old_string: "keep\n", new_string: "" }, o), null);
  assert.equal(judge("Write", { file_path: `${H}/work/app/CLAUDE.md`, content: "" }, o), null);
  assert.equal(judge("Write", { file_path: `${H}/.claude/skills/x/SKILL.md`, content: "" }, o), null);
  assert.equal(judge("apply_patch", { command: `*** Begin Patch\n*** Update File: ${S}\n@@\n-a\n+b\n*** Delete File: old.txt\n*** End Patch` }, { ...o, host: "codex" }), null);
  assert.equal(judge("Read", { file_path: S }, o), null);
  assert.equal(judge("Task", { prompt: "rm -rf ~/.claude" }, o), null);
});

test("CLAUDE_CONFIG_DIR and AD_ROOT name kept folders too; macOS ignores case", () => {
  const env = { CLAUDE_CONFIG_DIR: "/srv/claude", AD_ROOT: "/srv/ad" };
  for (const c of ["rm -rf /srv/claude", "rm -rf $CLAUDE_CONFIG_DIR", "rm /srv/claude/settings.json", "rm -rf $AD_ROOT", "rm -rf ~/.claude"]) assert.ok(sh(c, { env }), c);
  assert.equal(sh("rm -rf /srv/other", { env }), null);
  assert.ok(sh("rm -rf /home/me/.CLAUDE", { platform: "darwin" }));
  assert.equal(sh("rm -rf /home/me/.CLAUDE"), null);
});

test("Codex's exec form is read as the shell reads it", () => {
  assert.ok(judge("shell", { command: ["bash", "-lc", "rm -rf ~/.claude"] }, { host: "codex" }));
  assert.ok(judge("shell", { command: ["rm", "-rf", "/home/me/.claude"] }, { host: "codex" }));
  assert.equal(judge("shell", { command: ["ls", "/home/me/.claude"] }, { host: "codex" }), null);
});

test("links are followed: a real home folder", { skip: process.platform === "win32" }, (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "delete-block-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, "home");
  const dots = path.join(dir, "dotfiles", "claude");
  fs.mkdirSync(path.join(dots, "skills"), { recursive: true });
  fs.mkdirSync(home);
  fs.symlinkSync(dots, path.join(home, ".claude"));
  fs.symlinkSync(home, path.join(dir, "link"));
  const real = (command) => deleteBlock({ tool_name: "Bash", tool_input: { command }, cwd: dir }, { home, env: {}, platform: "linux" });
  for (const c of ["rm -rf dotfiles", "rm -rf dotfiles/claude/skills", "rm -rf link/", "rm -rf link/.claude", "rm -rf link/.cl*"]) assert.ok(real(c), c);
  for (const c of ["rm link", "rm -rf dotfiles/claude/skills/one", "rm -rf other"]) assert.equal(real(c), null, c);
});

test("a long or odd line is answered quickly", () => {
  const t0 = Date.now();
  for (const c of [`rm ${"a/".repeat(20_000)}`, `rm ${"*".repeat(3000)}`, `echo ${"x ".repeat(60_000)}; rm y`, `rm ${"{a,b}".repeat(40)}`, `D=${"$D".repeat(500)}; rm $D`]) sh(c);
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
});
