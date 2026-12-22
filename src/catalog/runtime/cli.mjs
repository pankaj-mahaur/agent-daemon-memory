// `catalog start | detect | suggest | profile | find | show | browse | list` install and run nothing,
// so they run anywhere, an agent's shell and a pipe included. What they may write: the fact cache, the
// user's profile, the team copy when asked, and the usage log's ids. The verbs that need the install
// records, and every one that changes a file, live in verbs.mjs. Exit codes: 0 done,
// 1 not done, 2 usage or refused, 3 the data is missing or damaged.
import { PRODUCT, command } from "../../product.mjs";
import { CatalogDataError } from "./index.mjs";
import { SearchInputError } from "./search.mjs";
import { openCatalog } from "./serve.mjs";
import { PathRefused } from "./safe-fs.mjs";
import { INSTALL_VERBS, VERB_USAGE, VerbUsageError, verbMain } from "./verbs.mjs";
import { UnknownTagError, readProfile, saveProjectProfile, setProfile } from "./profile.mjs";
import { bundleRow, categoryRows, getAnswer, itemRow, listAnswer, projectFacts, projectLines, searchAnswer, servedBundles, shelfLines, suggestAnswer } from "./answers.mjs";

export const USAGE = [
  "usage: catalog <command>   (nothing is ever run)",
  "  start                      what this project looks like, the bundles that fit, the shelves",
  "  detect                     this project's stack and field, and the files that say so",
  "  suggest                    the 3 bundles that fit, why, and the install command to type",
  "  profile                    your tags for this project; profile set [--stack s] [--field f] [--ignore tag]",
  "                             profile save --project writes them into the repository for your team",
  "  find \"<words>\" [--kind k] [--category c] [--stack s] [--field f] [--phase p] [--serve s] [--tier t]",
  "                             [--include experimental|deprecated] [--limit n]",
  "  show <id> [--part body|meta|related|list|ref:<name>] [--page n]",
  "  browse [<category>]        the shelves, or one category's items; browse --bundles for the bundles",
  "  list [categories|tags|bundles|project|installed|related] [<category or id>]",
  ...VERB_USAGE,
].join("\n");

/** Words for a person at a terminal. */
const SAY = Object.freeze({
  get: (id) => `catalog show ${id} --part body`,
  ref: (id) => `catalog show ${id} --part body`,
  related: (id) => `catalog show ${id} --part related`,
  wider: "catalog browse",
  part: (id, part, page) => `catalog show ${id} --part ${part} --page ${page}`,
});

/** flag -> [option, repeatable] */
const FLAGS = {
  find: { kind: ["kind"], category: ["category"], stack: ["stack", true], field: ["field", true], include: ["include", true], limit: ["limit"], phase: ["phase"], serve: ["serve"], tier: ["tier"] },
  show: { part: ["part"], page: ["page"] },
  browse: {},
  list: {},
  start: {},
  detect: {},
  suggest: {},
  profile: { stack: ["stack", true], field: ["field", true], ignore: ["ignore", true] },
};
/** verb -> its option that takes no value */
const SWITCHES = { browse: "bundles", profile: "project" };

class UsageError extends Error {}

function parse(verb, argv) {
  const words = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      words.push(a);
      continue;
    }
    if (Object.hasOwn(SWITCHES, verb) && a === `--${SWITCHES[verb]}`) {
      opts[SWITCHES[verb]] = true;
      continue;
    }
    const name = a.slice(2);
    if (!Object.hasOwn(FLAGS[verb], name)) throw new UsageError(`unknown option ${a.slice(0, 40)}`);
    const [key, many] = FLAGS[verb][name];
    const value = argv[++i];
    if (value === undefined || value.startsWith("--")) throw new UsageError(`${a} needs a value`);
    if (many) (opts[key] ??= []).push(...value.split(",").filter(Boolean));
    else opts[key] = value;
  }
  return { words, opts };
}

const number = (value, flag) => {
  if (value === undefined) return undefined;
  if (!/^\d{1,3}$/.test(value) || Number(value) < 1) throw new UsageError(`${flag} takes a whole number from 1`);
  return Number(value);
};

function find(index, words, { phase, serve, tier, limit, include = [], ...opts }, ctx) {
  if (!words.length) throw new UsageError("find needs words");
  if (tier && !["core", "curated", "experimental"].includes(tier)) throw new UsageError("--tier is core, curated or experimental");
  const where = phase || serve || tier ? (row) => (!phase || row.tags.phase.includes(phase)) && (!serve || row.serve === serve) && (!tier || row.tier === tier) : undefined;
  return searchAnswer(index, { ...opts, query: words.join(" "), limit: number(limit, "--limit"), include: tier === "experimental" ? [...include, "experimental"] : include, where }, ctx);
}

function start(index, ctx) {
  const shelves = shelfLines(index);
  return [
    `${PRODUCT.package} catalog ${index.version}`,
    "",
    "This project:",
    ...projectLines(index, ctx.cwd, ctx).map((l) => `  ${l}`),
    "",
    ...(shelves.length ? ["Shelves:", ...shelves.map((l) => `  ${l}`)] : ["No item is ready to show yet."]),
    "",
    `Next: catalog find "<words>", catalog browse <category>, catalog show <id>  (${command("catalog <command>")})`,
    "To install: `catalog plan <id>` shows what it would write; `catalog install <id>` is typed by you, in your own terminal.",
  ].join("\n");
}

function detectLines(index, { cwd, env }) {
  const facts = projectFacts(index, cwd, env);
  const { ignore } = readProfile(cwd, { env, dataDir: index.dir });
  const axis = (name, list, row) => (list.length ? [`${name}:`, ...list.map((t) => `  ${t.tag} ${t.score}${row(t)}`)] : [`${name}: nothing detected`]);
  return [
    "catalog detect",
    ...axis("stack", facts.stack, (t) => ` (${t.evidence.join(", ")})`),
    ...axis("field", facts.field, (t) => (t.confirmed === false ? " (unconfirmed)" : "")),
    `monorepo: ${facts.monorepo ? "yes" : "no"}`,
    ...(facts.host.length ? [`agent setup: ${facts.host.join(", ")}`] : []),
    ...(ignore.length ? [`left out by your profile: ${ignore.join(", ")}`] : []),
  ].join("\n");
}

function profile(index, [action, ...extra], { project, ...change }, { cwd, env }) {
  const tags = Object.keys(change).length > 0;
  const wrong = extra.length || (action === undefined ? tags || project : action === "set" ? !tags || project : action === "save" ? tags || !project : true);
  if (wrong) throw new UsageError("profile takes nothing, set with --stack, --field or --ignore, or save --project");
  if (action === "save") return `catalog profile saved to ${saveProjectProfile(cwd, { env, dataDir: index.dir })}`;
  if (action === "set") setProfile(cwd, change, { env, dataDir: index.dir });
  const now = readProfile(cwd, { env, dataDir: index.dir });
  return ["catalog profile", ...["stack", "field", "ignore"].map((k) => `${k}: ${now[k].join(", ") || "-"}`), ...(action === "set" ? ["Saved for this project on this machine."] : [])].join("\n");
}

function browse(index, words, { bundles }) {
  if (bundles) {
    const all = servedBundles(index);
    return all.length ? all.map((b) => bundleRow(index, b)).join("\n") : "No bundle is ready to show yet.";
  }
  if (!words.length) {
    const shelves = shelfLines(index);
    return shelves.length ? shelves.join("\n") : "No item is ready to show yet.";
  }
  const { categories } = index.data("taxonomy.json");
  const category = words[0];
  if (!Object.hasOwn(categories, category)) throw new UsageError(`no such category: ${category.slice(0, 40)} (${Object.keys(categories).join(", ")})`);
  const rows = categoryRows(index, category);
  if (!rows.length) return `${categories[category].title}\nNo item here is ready to show yet.`;
  const out = [categories[category].title];
  for (const sub of new Set(rows.map((r) => r.sub))) out.push("", `${categories[category].subs[sub]?.title ?? sub}:`, ...rows.filter((r) => r.sub === sub).map((r) => `  ${itemRow(r)}`));
  return out.join("\n");
}

/** -> the exit code. `dirs` and `version` are for tests; by default this copy's own data and version. */
export async function catalogMain(argv, { out = (l) => console.log(l), err = (l) => console.error(l), env = process.env, cwd = process.cwd(), dirs, version, seams } = {}) {
  const [verb, ...rest] = argv;
  if (!verb || verb === "help" || verb === "--help" || verb === "-h") {
    out(USAGE);
    return verb ? 0 : 2;
  }
  if (!Object.hasOwn(FLAGS, verb) && !INSTALL_VERBS.includes(verb)) {
    err(`unknown command ${verb.slice(0, 40)}\n${USAGE}`);
    return 2;
  }
  const ctx = { cwd, env, say: SAY };
  const open = () => openCatalog({ env, ...(dirs ? { dirs } : {}), ...(version ? { version } : {}) });
  try {
    if (INSTALL_VERBS.includes(verb)) return await verbMain(verb, rest, { index: open(), out, err, env, cwd, seams });
    const { words, opts } = parse(verb, rest);
    if (["detect", "suggest"].includes(verb) && words.length) throw new UsageError(`${verb} takes no words`);
    const index = open();
    if (verb === "find") out(find(index, words, opts, ctx));
    else if (verb === "browse") out(browse(index, words, opts));
    else if (verb === "start") out(start(index, ctx));
    else if (verb === "detect") out(detectLines(index, ctx));
    else if (verb === "suggest") out(suggestAnswer(index, ctx));
    else if (verb === "profile") out(profile(index, words, opts, ctx));
    else if (verb === "list") {
      const [what = "categories", of] = words;
      if (!["categories", "tags", "bundles", "project", "installed", "related"].includes(what)) throw new UsageError(`list takes categories, tags, bundles, project, installed or related`);
      if (what === "related" && !of) throw new UsageError("list related needs an item id");
      out(listAnswer(index, { what, of }, ctx));
    } else {
      if (words.length !== 1) throw new UsageError("show needs one item id");
      const [id] = words;
      out(getAnswer(index, { id, part: opts.part ?? "meta", page: number(opts.page, "--page") ?? 1 }, ctx));
    }
    return 0;
  } catch (e) {
    if (e instanceof CatalogDataError) {
      err(e.message);
      return 3;
    }
    if (e instanceof PathRefused) {
      err(`${e.message}. Nothing more was changed.`);
      return 2;
    }
    if (e instanceof UsageError || e instanceof VerbUsageError || e instanceof SearchInputError || e instanceof UnknownTagError) {
      err(`${e.message}\n${USAGE}`);
      return 2;
    }
    err(e.message);
    return 1;
  }
}
