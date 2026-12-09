// Why a check failed, from a fixed list of reasons. The runner's output is read here
// and dropped: only a code from this list leaves the function, so what is kept as
// evidence (and what a lesson says) can never hold the output's own text, a secret in it,
// or a path. Several runs that fail for the same code are what the lessons bridge offers
// (lessons.mjs).
//
//   classifyCause(output) -> code | null
//   CAUSES[code]          -> { lesson, advice, offer }   offer: worth a lesson when it recurs

const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const TAIL = 300_000;

// Order matters: the first match wins, most specific first.
const RULES = [
  ["port-in-use", /EADDRINUSE|address already in use|port \d+ (?:is )?already in use|bind: address already in use/i],
  ["service-down", /ECONNREFUSED|connection refused|could not connect to (?:server|database)|can'?t connect to (?:mysql|postgres|server)|connect: connection refused|dial tcp [^\n]*: connect|no such host|redis[^\n]*(?:refused|unavailable)|database [^\n]*does not exist/i],
  ["missing-env", /(?:environment variable|env(?:ironment)? var)[^\n]{0,60}(?:not set|missing|required|undefined)|(?:missing|undefined|unset|required)[^\n]{0,30}environment variable|KeyError: ['"][A-Z][A-Z0-9_]{2,}['"]/i],
  ["missing-config", /(?:no|missing|could not find|couldn'?t find|cannot find|can'?t find)[^\n]{0,40}(?:eslint|prettier|clippy|golangci|checkstyle|tsconfig|jest|vitest|pytest|ruff|mypy)[^\n]{0,20}config|eslint couldn'?t find|no eslint configuration|cannot read config file|config(?:uration)? file [^\n]{0,60}(?:not found|missing|does not exist)/i],
  ["missing-dependency", /cannot find module|ERR_MODULE_NOT_FOUND|modulenotfounderror|no module named|command not found|cannot find package|could not find crate|no matching package named|could not resolve dependencies|failed to collect dependencies|unresolved dependency|could not find artifact|package [^\n]{0,80} is not in (?:goroot|std)/i],
  ["network", /ENOTFOUND|getaddrinfo|could not transfer artifact|unknownhostexception|temporary failure in name resolution|network is unreachable|could not resolve host|could not get resource|failed to download|unable to access .{0,80}(?:timed out|resolve)/i],
  ["permission", /EACCES|permission denied|operation not permitted/i],
  ["compile-error", /error\[E\d+\]|SyntaxError|cannot find symbol|COMPILATION ERROR|\[build failed\]|error: could not compile|compilation failed|error TS\d+|\bundefined: \w+/i],
];

/** code -> what a lesson says and advises. Fixed text; offer: whether a repeat is worth a lesson. */
export const CAUSES = Object.freeze({
  "port-in-use": { lesson: "a port it needs is already in use", advice: "Stop whatever holds the port, or give the tests a free one, before running verify.", offer: true },
  "service-down": { lesson: "a service it needs (database, cache or server) is not reachable", advice: "Start that service before running verify.", offer: true },
  "missing-env": { lesson: "an environment variable it needs is not set", advice: "Set it in the shell that runs verify (verify never reads or stores its value).", offer: true },
  "missing-config": { lesson: "a tool's config file is missing", advice: "Add the config the tool expects, or the check cannot run.", offer: true },
  "missing-dependency": { lesson: "a dependency or tool is not installed", advice: "Install the project's dependencies before running verify.", offer: true },
  network: { lesson: "it needs network access that is not available", advice: "Run verify where the network (or the package cache) is reachable.", offer: true },
  permission: { lesson: "a file or port is not permitted to it", advice: "Check the file and folder permissions the check needs.", offer: true },
  timeout: { lesson: "it runs out of its time box", advice: "Run the full plan (verify-run) or narrow the check to the changed part.", offer: true },
  "compile-error": { lesson: "the code does not compile", advice: "", offer: false },
});

export const isCause = (c) => typeof c === "string" && Object.hasOwn(CAUSES, c);

/** The reason code for a failing check's output, or null. Reads only the output's tail. */
export function classifyCause(output) {
  const text = String(output ?? "").slice(-TAIL).replace(ANSI, "");
  if (!text) return null;
  for (const [code, re] of RULES) if (re.test(text)) return code;
  return null;
}
