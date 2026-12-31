// The catalog item that fits what the user just asked for, said beside the prompt: one line, for the kinds of task in the table below.
// (prompt.submit, hooks/core/prompt-submit.mjs; the setting `guide.moments`.)
//
// Why a table and not a search: matching every prompt against the whole catalog by its words was tried on real prompts. Either about half of
// the hits were wrong, or a strict bar left nearly nothing. Few kinds, each with a pattern of its own, are right far more often, and cost no
// look at the catalog's data. A kind that isn't here is still found by `catalog_search`.
//
// Text only, from this file: nothing of the prompt is repeated, nothing is asked or blocked. An item is named once per session.

const DAY = 24 * 60 * 60 * 1000;
/** A longer prompt is a report or a paste: a word in it says little about what is wanted. */
export const MOMENT_MAX_WORDS = 120;
export const MOMENT_MIN_WORDS = 3;

const DO = "(?:do|run|make|write|draft|create|prepare|give|need|want|start|perform|put together|finish|update|set up|plan|add|karo|banao|likho|kar do|bana do)";
const near = (a, b, gap = 40) => new RegExp(`\\b${a}\\b.{0,${gap}}\\b${b}|\\b${b}.{0,${gap}}\\b${a}\\b`, "i");

/**
 * [item id, what it helps with, pattern]. The first match wins, so the narrower kinds stand first. Every id is an accepted item of the
 * shipped catalog (test/catalog-moments.test.mjs).
 */
export const MOMENTS = Object.freeze([
  ["flake-hunt", "finding why a test fails only now and then", /\bflak(?:y|iness)\b|\btests?\b.{0,40}\b(?:sometimes|intermittent(?:ly)?|at random|randomly|now and then|kabhi)\b|\b(?:sometimes|intermittent(?:ly)?|randomly)\b.{0,30}\btests?\b.{0,20}\bfail/i],
  ["incident-postmortem", "writing the postmortem of an outage", /\bpost-?mortem\b|\b(?:incident|outage) (?:report|review|write-?up)\b/i],
  ["rollback-release", "going back to the last working release", /\broll(?:ing)? ?back\b.{0,40}\b(?:release|deploy(?:ment)?|version|production|prod|live)\b|\b(?:release|deploy(?:ment)?|production|prod|live)\b.{0,40}\broll(?:ing)? ?back\b/i],
  ["schema-change", "changing a database table without breaking what uses it", /\b(?:write|add|create|make|run|fix)\b.{0,30}\b(?:db |database |sql |schema )?migrations?\b|\balter table\b|\bcolumns?\b.{0,60}\b(?:tables?|database|db|sql|postgres|mysql|sqlite)\b(?! of contents)|\b(?:tables?|database|db|sql)\b.{0,60}\bcolumns?\b|\bwrite the sql\b/i],
  ["merge-branch-safely", "bringing another branch in and resolving its conflicts", /\b(?:resolv\w*|fix|solve)\b.{0,30}\bconflicts?\b|\bconflicts?\b.{0,30}\b(?:resolv\w*|fix|solve)\b|\b(?:merge|pull|rebase)\b.{0,30}\b(?:main|master|dev|develop|staging)\b.{0,20}\b(?:into|in (?:this|my|the) branch|to this branch)\b/i],
  ["code-reviewer", "a review of a change before it is merged", /\breview\b.{0,30}\b(?:my (?:last |latest |recent )?(?:changes?|code|diff|commits?)|this (?:diff|change|branch|pr|pull request|code)|the (?:diff|changes?|branch|pr|pull request)|pr ?#?\d+)\b|\bcode review\b|\b(?:do|run|start|karo|kardo)\b.{0,30}\bfinal review\b|\bfinal review\b.{0,20}\b(?:karo|kar do|kardo|and commit|then commit)\b/i],
  ["web-app-security-patterns", "reviewing login, session and form code for security", /\bsecurity (?:review|audit|check|pass)\b.{0,60}\b(?:login|sign-?in|session|auth\w*|password|form|cookie)|\b(?:login|sign-?in|session|auth\w*|password|cookie)\b.{0,60}\bsecurity (?:review|audit|check|pass)\b/i],
  ["security-pass", "a security review", /\bsecurity (?:review|audit|check|pass|scan)\b|\b(?:check|review|audit|scan)\b.{0,40}\b(?:security (?:holes?|issues?|problems?)|vulnerabilit(?:y|ies))\b/i],
  ["launch-plan", "planning a launch or an announcement", /\blaunch (?:plan|checklist)\b|\b(?:plan|prepare)\b.{0,30}\b(?:the |our |a )?(?:product |app |public )?launch\b|\bgo-?live plan\b/i],
  ["write-release-notes", "writing release notes", near(DO, "release notes?\\b")],
  ["changelog-upkeep", "keeping a changelog", near(DO, "change-?log\\b")],
  ["release-cut", "cutting a release", /\b(?:cut|ship|publish|prepare|make)\b.{0,20}\b(?:a |the |new |next )*release\b|\bbump the version\b.{0,30}\b(?:tag|publish|release)\b/i],
  ["decision-record", "recording a technical decision", /\b(?:adr|architecture decision record|decision record)\b/i],
  ["upgrade-train", "upgrading a dependency with proof", /\b(?:upgrade|bump|migrate)\b.{0,30}\b(?:to v?\d+|from v?\d+|major version|latest version|dependenc(?:y|ies))\b/i],
  ["query-performance-review", "a slow database query", /\bslow\b.{0,30}\b(?:quer(?:y|ies)|sql)\b|\b(?:quer(?:y|ies)|sql)\b.{0,40}\b(?:slow|takes? \d+ ?s(?:ec\w*)?|too long)\b/i],
  ["web-perf-pass", "a slow or stuttering page", /\b(?:page|site|website|app|scroll\w*|animation)\b.{0,30}\b(?:is |feels? |loads? |too |very |so )+(?:slow\w*|laggy|janky|stutter\w*)\b|\b(?:page speed|lighthouse|core web vitals)\b/i],
  ["e2e-playwright-kit", "end-to-end tests in a browser", /\b(?:e2e|end-to-end)\b.{0,20}\btests?\b|\bplaywright\b.{0,30}\btests?\b/i],
  ["dead-code-sweep", "removing code nothing uses", /\b(?:remove|delete|find|clean ?up|sweep)\b.{0,40}\b(?:dead|unused|unreachable)\b.{0,20}\b(?:code|files?|exports?|components?|functions?|dependenc\w+)\b|\b(?:remove|delete)\b.{0,40}\b(?:files?|code|functions?|components?)\b.{0,30}\bnothing uses\b/i],
  ["ci-bootstrap", "setting up CI for a repository", /\b(?:set ?up|create|add|write)\b.{0,30}\b(?:ci(?:\/cd)?|github actions?)\b.{0,20}(?:pipeline|workflow)?/i],
  ["experiment-plan", "planning an A/B test", /\ba\/b test\w*\b|\bsplit test\b/i],
  ["tracking-plan", "planning which events to track", /\b(?:tracking|analytics|event) plan\b|\b(?:add|set ?up|plan)\b.{0,30}\b(?:analytics|event tracking)\b/i],
  ["seo-sweep", "an SEO check of a site", near("(?:audit|check|review|improve|fix|do|sweep)", "seo\\b")],
  ["landing-page-build", "building a landing page", /\b(?:build|create|make|design|write)\b.{0,30}\blanding page\b/i],
  ["article-pipeline", "writing a blog post or an article", /\b(?:write|draft|rework|rewrite)\b.{0,30}\b(?:blog ?post|blog|article|tutorial)\b/i],
  ["stakeholder-message", "a short note to a client or a manager", /\b(?:write|draft|give me|send|make)\b.{0,30}\b(?:message|msg|email|mail|note|update)\b.{0,20}\b(?:for|to) (?:the |my |our )?(?:client|manager|senior|boss|customer|stakeholders?)\b/i],
  ["competitor-teardown", "studying how similar products do it", /\bcompetitors?\b.{0,40}\b(?:analy\w+|teardown|compare|study|research)\b|\b(?:analy[sz]e|compare|study|research)\b.{0,40}\bcompetitors?\b/i],
  ["caption-pass", "subtitling a video", /\b(?:add|make|generate|create|burn)\b.{0,30}\b(?:captions|subtitles)\b/i],
  ["preview-share", "showing local work through a link", /\btunnel\b.{0,40}\b(?:link|share|url|start)\b|\b(?:start|share|open|give)\b.{0,30}\btunnel\b/i],
]);

/** A yes, a thanks or the like at the start: what comes after it is the request. */
const OPENING = /^(?:(?:y|yes|yeah|yep|ok|okay|sure|haan?|ji|theek hai|thik hai|great|nice|good|perfect|thanks|now|and|also|then|so|bro|hey|please)\b[\s,.!:-]*)+/i;
const ASKS_ABOUT = /^(?:what(?:'s| is| are| does| was)|explain|which|who|when|where|define|(?:is|are|was|were) (?:it|the|this|that|there|all|any|we|you)|did|why (?:do|did) (?:you|we))\b/i;

/** The words of the request itself: no code, pasted text, links, pictures or paths. */
export function requestText(prompt) {
  return String(prompt ?? "")
    .slice(0, 8000)
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/^\s*>.*$/gm, " ")
    .replace(/\[Image[^\]]{0,40}\]/gi, " ")
    .replace(/\bhttps?:\/\/\S+/g, " ")
    .replace(/(?:[A-Za-z]:)?[\w.@~-]{0,80}[\\/][\w\\/.@~-]{1,300}/g, (p) => (/^(?:a\/b|ci\/cd|and\/or)$/i.test(p) ? p : ` ${p.split(/[\\/]/).pop()} `))
    .replace(/\s+/g, " ")
    .trim();
}

/** The kind of task a prompt asks for: { id, about }, or null. Pure. */
export function momentOf(prompt) {
  if (/^\s*\//.test(String(prompt ?? ""))) return null; // a typed command
  const text = requestText(prompt).replace(OPENING, "");
  const words = text ? text.split(" ").length : 0;
  if (words < MOMENT_MIN_WORDS || words > MOMENT_MAX_WORDS || ASKS_ABOUT.test(text)) return null;
  const hit = MOMENTS.find(([, , pattern]) => pattern.test(text));
  return hit ? { id: hit[0], about: hit[1] } : null;
}

export const momentText = ({ id, about }) =>
  `The catalog has a reviewed procedure for ${about}: \`${id}\`. \`catalog_get\` with that id shows it. It is there to be used where it fits; the user's request and this project's own rules come first.`;

/** Are the catalog's tools listed in this session? As the memory server decides it: the plugin lists them unless the user turned them off. */
export async function catalogServed({ plugin = false, env = process.env } = {}) {
  const { packSetting, packSettingSet } = await import("./settings.mjs");
  if (packSetting("packs.enabled", { env }) === "off") return false;
  return (plugin ? packSettingSet("catalog.serve", { env }) : packSetting("catalog.serve", { env })) !== "off";
}

/** The line for this prompt, or null. Anything that throws adds nothing (the caller's `quietly`). */
export async function catalogMoment(input, { plugin = false, env = process.env, root, now = Date.now() } = {}) {
  const found = momentOf(input?.prompt);
  if (!found) return null; // (nearly every prompt stops here: no setting is read, no file opened)
  const { packSetting } = await import("./settings.mjs");
  if (packSetting("guide.moments", { env }) === "off" || !(await catalogServed({ plugin, env }))) return null;
  const session = typeof input.session_id === "string" ? input.session_id : null;
  const { claimDelivery } = await import("../memory/recall-deliver.mjs");
  const said = { session, event: "catalog.moment", what: found.id };
  if (!claimDelivery(said, { ...(root ? { root } : {}), now, windowMs: DAY })) return null;
  return momentText(found);
}
