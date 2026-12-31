// What the engine does not check. It parses, lints, builds and runs the project's own tests; a
// migration, an API document, a Dockerfile or a sign-in route needs a look no command here gives. The
// changed paths are matched against the table below, and the plan and the summary name the technique
// skill that covers each kind, so "nothing skipped" is never read as "all of it was checked".
//
//   uncheckedAreas(changed)   ->  [{ skill, what, refs, files }]
//   untestedCode(detection)   ->  [{ file, names }]   (names: [] when no test names the file at all)
//   uncheckedLines(plan)      ->  the lines of the section, [] when there is nothing to say

import fs from "node:fs";
import path from "node:path";
import { changedText, isCodePath, isGoTestFile, isJsTestFile, isJvmTestFile, isPyTestFile, isRustTestFile, listFiles } from "./detect.mjs";

const isTest = (f) => isJsTestFile(f) || isPyTestFile(f) || isGoTestFile(f) || isRustTestFile(f) || isJvmTestFile(f);
/** A path's words, camelCase split: "src/requireAuth.ts" -> src, require, auth, ts. */
const words = (f) => f.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const ACCESS = new Set(["auth", "authn", "authz", "authentication", "authorization", "authenticate", "authorize", "oauth", "oidc", "saml", "sso", "login", "logout", "signin", "signup", "password", "passwords", "credential", "credentials", "jwt", "csrf", "cors", "permission", "permissions", "rbac", "acl", "crypto", "secret", "secrets"]);
const name = (re) => (f) => re.test(path.posix.basename(f));

/** One row per kind of file: the technique skill that covers it, and the reference to open there. */
export const AREAS = Object.freeze([
  { skill: "verify-security", what: "sign-in, access or secrets code", refs: ["static-security", "security-regression"], fits: (f) => isCodePath(f) && !isTest(f) && words(f).some((w) => ACCESS.has(w)) },
  { skill: "verify-security", what: "a dependency manifest or lockfile", refs: ["dependency-review"], fits: name(/^(package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|requirements[\w.-]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|Pipfile(\.lock)?|go\.(mod|sum)|Cargo\.(toml|lock)|pom\.xml|build\.gradle(\.kts)?|libs\.versions\.toml|Gemfile(\.lock)?|composer\.(json|lock))$/) },
  { skill: "verify-ui", what: "something a user sees", refs: ["ui-ux", "accessibility"], fits: (f) => !isTest(f) && /\.(jsx|tsx|vue|svelte|astro|css|scss|sass|less|html?)$/i.test(f) },
  { skill: "verify-ship", what: "a database migration or schema", refs: ["deploy-integration"], fits: (f) => !isTest(f) && (/(^|\/)(migrations?|migrate|alembic\/versions)\/[^/]/i.test(f) || /\.(sql|prisma)$/i.test(f)) },
  { skill: "verify-ship", what: "a container, deploy or pipeline file", refs: ["deploy-config"], fits: (f) => /(^|\/)(Dockerfile|Containerfile)(\.[\w-]+)?$|\.dockerfile$|(^|\/)(docker-)?compose[\w.-]*\.ya?ml$|\.(tf|tfvars)$|(^|\/)(k8s|kubernetes|helm|charts|terraform|deploy|ansible)\/.+\.(ya?ml|json|tf|tpl)$|(^|\/)\.github\/workflows\/|(^|\/)(\.gitlab-ci\.yml|\.travis\.yml|azure-pipelines\.yml|bitbucket-pipelines\.yml|Jenkinsfile|Procfile|nginx\.conf|fly\.toml|vercel\.json|netlify\.toml|render\.yaml|serverless\.ya?ml)$|(^|\/)\.circleci\//i.test(f) },
  { skill: "verify-quality", what: "an API contract", refs: ["contract"], fits: (f) => /(^|\/)[\w.-]*(openapi|swagger|asyncapi)[\w.-]*\.(ya?ml|json)$|\.(proto|graphqls?|gql|avsc)$/i.test(f) },
]);

/** The rows the changed paths match, in the table's order. */
export const uncheckedAreas = (changed) =>
  AREAS.map(({ skill, what, refs, fits }) => ({ skill, what, refs, files: (changed ?? []).filter(fits) })).filter((a) => a.files.length);

/* ------------------------------------------------------------------ */
/* Changed code no test names                                           */
/* ------------------------------------------------------------------ */

const JS = { ext: /\.(c|m)?[jt]sx?$|\.(vue|svelte)$/, defs: [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]{1,200})?=\s*(?:async\s*)?(?:function\b|\([^)]{0,300}\)\s*(?::[^=]{1,200})?=>|[A-Za-z_$][\w$]*\s*=>)/, /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/] };
const LANGS = [
  JS,
  { ext: /\.py$/, defs: [/^(?:async\s+)?def\s+([A-Za-z]\w*)/, /^class\s+([A-Za-z]\w*)/] },
  { ext: /\.go$/, defs: [/^func\s+(?:\([^)]{0,200}\)\s*)?([A-Z]\w*)/] },
  { ext: /\.rs$/, defs: [/^\s*pub\s+(?:async\s+)?fn\s+(\w+)/] },
  { ext: /\.kt$/, defs: [/^\s*(?:public\s+)?(?:suspend\s+)?fun\s+(?:<[^>]{1,100}>\s*)?(\w+)/] },
];
// Settings, type declarations and a tool's own setup files: no test names those.
const NOT_LOGIC = /(^|\/)[\w.-]+\.(config|setup)\.[cm]?[jt]s$|\.d\.[cm]?ts$|(^|\/)(conftest|setup|__init__|manage)\.py$|(^|\/)(gulpfile|gruntfile)\.[cm]?js$|\.stories\.[jt]sx?$/i;
const CAPS = Object.freeze({ files: 5000, tests: 2000, fileBytes: 512 * 1024, bytes: 24 * 1024 * 1024, line: 400, named: 50 });
const has = (text, word) => new RegExp(`(?<![\\w$])${word.replace(/[^\w]/g, "\\$&")}(?![\\w$])`).test(text);

/** Does the module hand this name out? A helper only its own file sees needs no test of its own. */
function exported(text, n) {
  const inline = new RegExp(`^\\s*export\\s+(?:default\\s+)?(?:async\\s+)?(?:abstract\\s+)?(?:function\\s*\\*?|const|let|var|class)\\s*${n.replace(/\$/g, "\\$")}(?![\\w$])`, "m");
  if (inline.test(text)) return true;
  const lists = [...text.matchAll(/\bexport\s*\{([^}]{0,4000})\}|\bmodule\.exports\s*=\s*(?:\{([^}]{0,4000})\}|([\w$]+))|\bexports\.([\w$]+)\s*=|\bexport\s+default\s+([\w$]+)/g)];
  return lists.some((m) => has(m.slice(1).filter(Boolean).join(" "), n));
}

/** Every test's path and text, or null when there are more than can be read: then nothing is claimed. */
function testTexts(root) {
  const all = listFiles(root, { max: CAPS.files });
  if (all.length >= CAPS.files) return null;
  const tests = all.filter(isTest);
  if (tests.length > CAPS.tests) return null;
  let left = CAPS.bytes;
  const out = [];
  for (const f of tests) {
    try {
      const { size } = fs.statSync(path.join(root, f));
      if (size > CAPS.fileBytes || (left -= size) < 0) return null;
      out.push(`${f}\n${fs.readFileSync(path.join(root, f), "utf8")}`);
    } catch {
      return null;
    }
  }
  return out;
}

/**
 * Changed code no test names: the whole file, or the functions the change adds or touches in a file the tests do know. A name found
 * proves nothing, so this only ever says what is missing. Nothing is said with no diff, no tests at all (the plan says that itself), or
 * more tests than can be read.
 */
export function untestedCode({ root, changed }) {
  const code = (changed ?? []).filter((f) => isCodePath(f) && !isTest(f) && !NOT_LOGIC.test(f) && fs.existsSync(path.join(root, f))).slice(0, CAPS.named);
  if (!code.length) return [];
  const texts = testTexts(root);
  if (!texts?.length) return [];
  const added = changedText(root, code);
  const out = [];
  for (const file of code) {
    let text;
    try {
      if (fs.statSync(path.join(root, file)).size > CAPS.fileBytes) continue;
      text = fs.readFileSync(path.join(root, file), "utf8");
    } catch {
      continue;
    }
    const lang = LANGS.find((l) => l.ext.test(file));
    const lines = String(added?.get(file) ?? "").split("\n").filter((l) => l.length <= CAPS.line);
    const defs = [...new Set(lines.flatMap((l) => (lang?.defs ?? []).map((re) => re.exec(l)?.[1]).filter(Boolean)))].filter((n) => lang !== JS || exported(text, n));
    const missing = defs.filter((n) => !texts.some((t) => has(t, n)));
    const base = path.posix.basename(file).replace(/\.[^.]+$/, "");
    const stem = /^(index|main|mod|lib)$/i.test(base) ? path.posix.basename(path.posix.dirname(path.posix.resolve("/", file))) || base : base;
    // Rust keeps unit tests in the file; Go keeps them in the same folder.
    const own = (file.endsWith(".rs") && /#\[(?:\w+::)?test\]/.test(text)) || (file.endsWith(".go") && texts.some((t) => path.posix.dirname(t.slice(0, t.indexOf("\n"))) === path.posix.dirname(file)));
    const known = own || defs.length > missing.length || texts.some((t) => has(t, stem));
    if (!known) out.push({ file, names: [] });
    else if (missing.length) out.push({ file, names: missing });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The section                                                          */
/* ------------------------------------------------------------------ */

const show = (s) => String(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}`]/gu, "?").slice(0, 160);
const some = (list, n, put = show) => `${list.slice(0, n).map(put).join(", ")}${list.length > n ? ` and ${list.length - n} more` : ""}`;

/** One line per area and per file without a test. */
export function uncheckedLines(plan) {
  return [
    ...(plan.unchecked ?? []).map((a) => `- ${a.what} (${some(a.files, 3)}): read ${a.skill} (${a.refs.map((r) => `references/${r}.md`).join(", ")})`),
    ...(plan.untested ?? []).slice(0, 10).map((u) => `- ${show(u.file)}: ${u.names.length ? `no test names ${some(u.names, 5, (n) => `\`${n}\``)}` : "no test names this file"}: read verify-tests (references/unit.md)`),
    ...((plan.untested?.length ?? 0) > 10 ? [`- ${plan.untested.length - 10} more changed files no test names`] : []),
  ];
}
