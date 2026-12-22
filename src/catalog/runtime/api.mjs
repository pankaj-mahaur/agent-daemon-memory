// The read functions behind `memory.catalog` (docs/api.md). Reviewed items only, and every answer is
// a fresh copy of plain data: a host app can't change what the next call reads.
import { cachedFacts, projectFacts } from "./answers.mjs";
import { recommend } from "./recommend.mjs";
import { search } from "./search.mjs";
import { listed, servedData } from "./serve.mjs";

// The cache's own fields (format, fingerprint, time) are not part of the answer.
const publicFacts = ({ stack, field, monorepo, host }) => ({ stack, field, monorepo, host });

function needCwd(cwd, verb) {
  if (typeof cwd !== "string" || !cwd) throw new TypeError(`catalog.${verb} needs cwd, the project folder`);
}

const row = ({ id, kind, title, summary, category, sub, tier, status, version, cost, tags, siblings }) => ({ id, kind, title, summary, category, sub, tier, status, version, delivery: cost, tags, siblings });

const READS = {
  detect(index, { cwd }, env) {
    needCwd(cwd, "detect");
    return publicFacts(projectFacts(index, cwd, env));
  },
  recommend(index, { cwd }, env) {
    needCwd(cwd, "recommend");
    const got = recommend(projectFacts(index, cwd, env), servedData(index));
    return { ...got, facts: publicFacts(got.facts) };
  },
  bundles: (index) => servedData(index).bundles,
  // Only the options a host may set: the rest of search() is the CLI's and the ranking's own.
  search(index, { query, kind, category, stack, field, include, limit, cwd }, env) {
    return search(index, { query, kind, category, stack, field, include, limit, facts: cachedFacts(cwd, { env, dataDir: index.dir }) });
  },
  list: (index, { category, include = [] }) => listed(index, include).filter((r) => !category || r.category === category).map(row),
};

/** One read over an opened catalog. */
export const catalogRead = (verb, index, args, { env }) => structuredClone(READS[verb](index, args, env));
