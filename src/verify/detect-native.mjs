// Go, Rust and Java/Kotlin (Maven, Gradle) projects, read from their files only (no
// network, no installs, no tool run). Each is a "stack" like detect.mjs's JS and Python
// ones, scoped by the git diff:
//
//   Go      one stack per go.mod (a repo with several modules checks only the touched ones)
//   Rust    one stack per Cargo workspace or crate; a workspace checks only the member
//           crates the diff touches (cargo test -p <crate>)
//   Maven   the root pom.xml; a multi-module build checks only the touched modules
//   Gradle  the root build; a multi-project build checks only the touched subprojects
//
//   nativeStacks(root, changed, files) -> { stacks, untouched, scoped }
//
// `files` is every file under root (relative, "/"), `changed` the diff's files or null.

import fs from "node:fs";
import path from "node:path";

export const isGoTestFile = (f) => /_test\.go$/.test(f);
export const isRustTestFile = (f) => /(^|\/)tests\/.+\.rs$/.test(f);
export const isJvmTestFile = (f) => /(^|\/)src\/test\/.+\.(java|kt|groovy|scala)$/.test(f) || /(Test|Tests|IT)\.(java|kt)$/.test(f);

const readText = (f, max = 400_000) => {
  try {
    const fd = fs.openSync(f, "r");
    try {
      const buf = Buffer.alloc(max);
      const n = fs.readSync(fd, buf, 0, max, 0);
      return buf.subarray(0, n).toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
};
const base = (f) => path.posix.basename(f);
const under = (dir, f) => dir === "." || f === dir || f.startsWith(`${dir}/`);
const inside = (dir, f) => (dir === "." ? f : f.slice(dir.length + 1));
const join = (dir, f) => (dir === "." ? f : `${dir}/${f}`);
const allTouched = (changed) => changed == null || changed.length === 0;
// A "../x" or absolute module path names nothing inside this repo.
const safeRel = (p) => {
  const n = path.posix.normalize(String(p).replace(/\\/g, "/"));
  return n && n !== "." && !n.startsWith("..") && !path.posix.isAbsolute(n) && !/^[A-Za-z]:/.test(n) ? n.replace(/\/$/, "") : null;
};

// Names that reach a command line (cargo -p, mvn -pl, gradle :x:test): plain words only, never a flag,
// a list separator or a shell/cmd metacharacter. A name that isn't plain isn't scoped to: the whole build runs.
export const PLAIN_CRATE = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
export const PLAIN_MODULE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;
export const PLAIN_PROJECT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(?::[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;

const GO_FILE = /\.go$|(^|\/)go\.(mod|sum|work)$|(^|\/)testdata\//;
const RUST_FILE = /\.rs$|(^|\/)Cargo\.(toml|lock)$|(^|\/)rust-toolchain(\.toml)?$/;
const JVM_FILE = /\.(java|kt|kts|scala|groovy|gradle|xml|properties)$|(^|\/)src\//;

// --- Go ---------------------------------------------------------------------

function goStacks(root, files, changed) {
  const mods = files.filter((f) => base(f) === "go.mod").map((f) => path.posix.dirname(f));
  const out = { stacks: [], untouched: [] };
  const workChanged = (changed ?? []).some((f) => base(f) === "go.work");
  for (const dir of mods) {
    const nested = mods.filter((m) => m !== dir && under(dir, m));
    const own = files.filter((f) => under(dir, f) && !nested.some((n) => under(n, f)));
    const tests = own.filter(isGoTestFile);
    const name = readText(path.join(root, dir, "go.mod"), 20_000)?.match(/^module\s+(\S+)/m)?.[1] ?? (dir === "." ? path.basename(root) : base(dir));
    const s = { kind: "go", lang: "Go", dir, name, runner: "go", hasTests: tests.length > 0, testFiles: tests.length, scripts: {} };
    const touched = allTouched(changed) || workChanged || changed.some((f) => under(dir, f) && !nested.some((n) => under(n, f)) && GO_FILE.test(f));
    (touched ? out.stacks : out.untouched).push(s);
  }
  return out;
}

// --- Rust -------------------------------------------------------------------

const RUST_TEST_RE = /#\[(?:\w+::)*test\b|#\[cfg\(test\)\]/;

function cargoInfo(root, dir) {
  const text = readText(path.join(root, dir, "Cargo.toml"), 200_000) ?? "";
  const ws = text.match(/^\[workspace\]([\s\S]*?)(?=^\[(?!workspace)|$(?![\s\S]))/m)?.[1] ?? null;
  const members = ws ? [...(ws.match(/^\s*members\s*=\s*\[([\s\S]*?)\]/m)?.[1] ?? "").matchAll(/["']([^"']+)["']/g)].map((m) => m[1]) : null;
  const pkg = text.match(/^\[package\]([\s\S]*?)(?=^\[|$(?![\s\S]))/m)?.[1] ?? null;
  const name = pkg?.match(/^\s*name\s*=\s*["']([^"']+)["']/m)?.[1] ?? null;
  return { name, members, isWorkspace: ws != null };
}

const globMatch = (glob, dir) => {
  const g = safeRel(glob);
  if (!g) return false;
  if (!/[*?]/.test(g)) return g === dir;
  const re = new RegExp(`^${g.split("/").map((seg) => (seg === "**" ? ".*" : seg.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]"))).join("/")}$`);
  return re.test(dir);
};

function cargoStacks(root, files, changed) {
  const dirs = files.filter((f) => base(f) === "Cargo.toml").map((f) => path.posix.dirname(f)).sort((a, b) => a.length - b.length || a.localeCompare(b));
  const out = { stacks: [], untouched: [] };
  const info = new Map(dirs.map((d) => [d, cargoInfo(root, d)]));
  const memberOf = new Map();
  const roots = [];
  for (const d of dirs) {
    if (memberOf.has(d)) continue;
    roots.push(d);
    const inf = info.get(d);
    if (inf.members?.length) for (const m of dirs) if (m !== d && under(d, m) && inf.members.some((g) => globMatch(g, inside(d, m)) || globMatch(g, m))) memberOf.set(m, d);
  }
  for (const dir of roots) {
    const inf = info.get(dir);
    const members = [...memberOf].filter(([, r]) => r === dir).map(([m]) => ({ dir: m, name: info.get(m).name ?? base(m) }));
    const nestedRoots = roots.filter((r) => r !== dir && under(dir, r));
    const own = files.filter((f) => under(dir, f) && !nestedRoots.some((n) => under(n, f)));
    const rs = own.filter((f) => f.endsWith(".rs"));
    let hasTests = rs.some(isRustTestFile);
    for (const f of rs.slice(0, 500)) {
      if (hasTests) break;
      if (RUST_TEST_RE.test(readText(path.join(root, f), 100_000) ?? "")) hasTests = true;
    }
    const mine = (f) => under(dir, f) && !nestedRoots.some((n) => under(n, f));
    const rel = allTouched(changed) ? null : changed.filter((f) => mine(f) && RUST_FILE.test(f));
    if (rel && !rel.length) {
      out.untouched.push({ kind: "rust", lang: "Rust", dir, name: inf.name ?? base(dir === "." ? path.basename(root) : dir), runner: "cargo", hasTests, testFiles: rs.filter(isRustTestFile).length, scripts: {} });
      continue;
    }
    // A change inside one member crate checks that crate (cargo test -p); anywhere else in the workspace, all of it.
    let crates = null;
    if (rel && members.length) {
      const hit = new Set();
      let whole = false;
      for (const f of rel) {
        const owner = members.filter((m) => under(m.dir, f)).sort((a, b) => b.dir.length - a.dir.length)[0];
        if (owner && PLAIN_CRATE.test(owner.name)) hit.add(owner.name);
        else whole = true;
      }
      if (!whole) crates = [...hit].sort();
    }
    out.stacks.push({
      kind: "rust",
      lang: "Rust",
      dir,
      name: inf.name ?? (members.length ? `${dir === "." ? path.basename(root) : base(dir)} workspace` : base(dir === "." ? path.basename(root) : dir)),
      runner: "cargo",
      workspace: inf.isWorkspace,
      members: members.map((m) => m.name),
      crates,
      hasTests,
      testFiles: rs.filter(isRustTestFile).length,
      scripts: {},
    });
  }
  return out;
}

// --- Maven / Gradle ---------------------------------------------------------

const stripXmlComments = (t) => t.replace(/<!--[\s\S]*?-->/g, "");

function jvmLang(own) {
  const kt = own.some((f) => /\.kts?$/.test(f) && !/(^|\/)(build|settings)\.gradle\.kts$/.test(f));
  const java = own.some((f) => f.endsWith(".java"));
  return kt ? (java ? "Java/Kotlin" : "Kotlin") : "Java";
}

function mavenStack(root, files, changed) {
  const text = readText(path.join(root, "pom.xml"), 400_000);
  if (text == null) return null;
  const xml = stripXmlComments(text);
  const modules = [...(xml.match(/<modules>([\s\S]*?)<\/modules>/)?.[1] ?? "").matchAll(/<module>\s*([^<]+?)\s*<\/module>/g)].map((m) => safeRel(m[1])).filter(Boolean);
  const noParent = xml.replace(/<parent>[\s\S]*?<\/parent>/, "");
  const name = noParent.match(/<artifactId>\s*([^<]+?)\s*<\/artifactId>/)?.[1] ?? path.basename(root);
  const tests = files.filter(isJvmTestFile);
  const s = { kind: "maven", lang: jvmLang(files), dir: ".", name, runner: "maven", hasTests: tests.length > 0, testFiles: tests.length, scripts: {}, modules: modules.length, subs: null };
  if (allTouched(changed)) return { s, touched: true };
  const rel = changed.filter((f) => JVM_FILE.test(f));
  if (!rel.length) return { s, touched: false };
  if (modules.length) {
    const hit = new Set();
    let whole = false;
    for (const f of rel) {
      const m = modules.filter((d) => under(d, f)).sort((a, b) => b.length - a.length)[0];
      if (m && PLAIN_MODULE.test(m)) hit.add(m);
      else whole = true;
    }
    if (!whole) s.subs = [...hit].sort();
  }
  return { s, touched: true };
}

function gradleStack(root, files, changed) {
  const names = ["build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"];
  const present = names.filter((n) => files.includes(n));
  if (!present.length) return null;
  const settings = ["settings.gradle", "settings.gradle.kts"].map((n) => readText(path.join(root, n), 100_000)).find((t) => t != null) ?? "";
  const subs = [];
  for (const m of settings.matchAll(/\binclude\s*\(?\s*((?:["'][^"'\n]+["']\s*,?\s*)+)/g)) {
    for (const q of m[1].matchAll(/["']([^"'\n]+)["']/g)) {
      const project = q[1].replace(/^:/, "");
      const dir = safeRel(project.split(":").join("/"));
      if (dir && !subs.some((x) => x.project === project)) subs.push({ project, dir });
    }
  }
  const tests = files.filter(isJvmTestFile);
  const wrapper = files.includes("gradlew") && files.includes("gradle/wrapper/gradle-wrapper.jar");
  const s = { kind: "gradle", lang: jvmLang(files), dir: ".", name: (settings.match(/rootProject\.name\s*=\s*["']([^"']+)["']/)?.[1]) ?? path.basename(root), runner: "gradle", hasTests: tests.length > 0, testFiles: tests.length, scripts: {}, wrapper, modules: subs.length, subs: null };
  if (allTouched(changed)) return { s, touched: true };
  const rel = changed.filter((f) => JVM_FILE.test(f));
  if (!rel.length) return { s, touched: false };
  if (subs.length) {
    const hit = new Set();
    let whole = false;
    for (const f of rel) {
      const m = subs.filter((x) => under(x.dir, f)).sort((a, b) => b.dir.length - a.dir.length)[0];
      if (m && PLAIN_PROJECT.test(m.project)) hit.add(m.project);
      else whole = true;
    }
    if (!whole) s.subs = [...hit].sort();
  }
  return { s, touched: true };
}

/**
 * @param {string} root
 * @param {string[]|null} changed
 * @param {string[]} files every file under root, relative and "/"-separated
 */
export function nativeStacks(root, changed, files) {
  const out = { stacks: [], untouched: [], scoped: false };
  const names = new Set(files.map(base));
  const take = (r) => {
    out.stacks.push(...r.stacks);
    out.untouched.push(...r.untouched);
  };
  if (names.has("go.mod")) take(goStacks(root, files, changed));
  if (names.has("Cargo.toml")) take(cargoStacks(root, files, changed));
  // Maven or Gradle at the root only: an Android or iOS folder inside a JS app is not this repo's own build.
  const jvm = (names.has("pom.xml") && files.includes("pom.xml") ? mavenStack(root, files, changed) : null) ?? (files.some((f) => /^(build|settings)\.gradle(\.kts)?$/.test(f)) ? gradleStack(root, files, changed) : null);
  if (jvm) (jvm.touched ? out.stacks : out.untouched).push(jvm.s);
  out.scoped = out.stacks.length + out.untouched.length > 1 || out.stacks.some((s) => s.crates || s.subs);
  return out;
}
