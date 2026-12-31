// The MCP protocol layer of ad's memory server (P5.1), pure: no I/O.
//
// Two eras, both answered by one process:
//   legacy (2024-11-05 … 2025-11-25): the client sends initialize first; this
//     process then answers with the legacy result shapes;
//   2026-07-28: no initialize; every request carries _meta with
//     io.modelcontextprotocol/protocolVersion and clientCapabilities; results
//     carry resultType (and list results ttlMs/cacheScope). The engine (0.163) opens
//     with server/discover in that mode (spike S-MCP); its client (rmcp 3.5.1)
//     rejects a discover result without ttlMs and cacheScope.
//
//   negotiateLegacy(v) → the version to answer initialize with
//   createSession() → {legacyVersion, cancelled, inFlight}
//   handle(session, msg, {listTools, callTool, serverInfo, instructions}) → response | null
//     msg {parseError: true} stands for a line that wasn't JSON.
//     callTool(name, args, { meta }) → text; a throw becomes isError content. meta is the call's _meta (Codex sends its session id there).

export const MODERN = ["2026-07-28"];
export const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const META_VERSION = "io.modelcontextprotocol/protocolVersion";
const META_CAPS = "io.modelcontextprotocol/clientCapabilities";
const META_SERVER = "io.modelcontextprotocol/serverInfo";
const TTL_MS = 3600000;

export const NO_ERA_TEXT = "Send initialize (MCP 2025-11-25 or earlier) or include _meta (2026-07-28).";

/** The legacy version to answer with: the client's when it is one we speak, else the newest legacy one. */
export function negotiateLegacy(requested) {
  return LEGACY.includes(requested) ? requested : LEGACY[0];
}

export function createSession() {
  return { legacyVersion: null, cancelled: new Set(), inFlight: new Map() };
}

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message, data) => ({ jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } });

/** The most a tool's arguments may weigh as JSON, in bytes: no tool needs more, and a handler never sees a megabyte of it. */
export const MAX_ARGS_BYTES = 64 * 1024;

/**
 * Integer properties that also took a numeric string before the server held the schemas (clampLimit in memory/service.mjs read
 * `limit` that way). Every other integer (an id, an item of ids, n) was never read from a string and stays refused as one.
 */
export const NUMERIC_STRING_PROPS = Object.freeze(new Set(["limit"]));

/** Lists of numbers a caller may give as one bare number (`done: 2` for a single step): it is read as a list of that one. */
export const ONE_OR_MORE_PROPS = Object.freeze(new Set(["done", "reopen"]));

const kindOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const typeOk = (want, v) => (want === "number" ? typeof v === "number" && Number.isFinite(v) : want === "integer" ? Number.isInteger(v) : want === "array" ? Array.isArray(v) : want === "object" ? v !== null && typeof v === "object" && !Array.isArray(v) : typeof v === want);

/**
 * One place that holds a call to the schema the tool declares: type, enum, minLength/maxLength, pattern, minimum/maximum,
 * minItems/maxItems, required properties, and the same for what is inside an array. A property the schema doesn't name is not refused (a
 * client may send extras; the schemas say additionalProperties:false and every host's tests send some): dropWhereClosed() removes it. A null (or missing) optional property is absent; a null required one is missing. → the first problem as text, or null.
 * `lenient`: property names whose integer may be a numeric string ("3"), as before.
 */
export function checkArguments(schema, value, at = "arguments", lenient = NUMERIC_STRING_PROPS, prop = null) {
  if (!schema || typeof schema !== "object") return null;
  if (schema.type === "integer" && typeof value === "string" && prop !== null && lenient.has(prop) && /^\s*\d{1,15}\s*$/.test(value)) value = Number(value);
  if (schema.type === "array" && schema.items?.type === "integer" && ONE_OR_MORE_PROPS.has(prop) && Number.isInteger(value)) value = [value];
  if (schema.type && !typeOk(schema.type, value)) return `${at} must be ${/^[aeiou]/.test(schema.type) ? "an" : "a"} ${schema.type} (got ${kindOf(value)})`;
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.join(", ")}`;
  if (typeof value === "string") {
    if (schema.maxLength !== undefined && value.length > schema.maxLength) return `${at} is too long (at most ${schema.maxLength} characters, got ${value.length})`;
    if (schema.minLength !== undefined && value.length < schema.minLength) return `${at} is too short (at least ${schema.minLength} characters)`;
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return `${at} has the wrong shape`;
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) return `${at} must be at least ${schema.minimum}`;
    if (schema.maximum !== undefined && value > schema.maximum) return `${at} must be at most ${schema.maximum}`;
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return `${at} has too many items (at most ${schema.maxItems})`;
    if (schema.minItems !== undefined && value.length < schema.minItems) return `${at} needs at least ${schema.minItems} item${schema.minItems === 1 ? "" : "s"}`;
    if (schema.items) for (let i = 0; i < value.length; i++) {
      const bad = checkArguments(schema.items, value[i], `${at}[${i}]`, lenient, null);
      if (bad) return bad;
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value) && schema.type === "object") {
    for (const k of schema.required ?? []) if (value[k] === undefined || value[k] === null) return `${at}.${k} is required`;
    for (const [k, sub] of Object.entries(schema.properties ?? {})) {
      if (value[k] === undefined || value[k] === null) continue;
      const bad = checkArguments(sub, value[k], `${at}.${k}`, lenient, k);
      if (bad) return bad;
    }
  }
  return null;
}

/** The arguments without the properties a closed schema (additionalProperties:false) doesn't name, so no handler ever sees one; nulls of optional properties go too. */
export function dropWhereClosed(schema, args) {
  const named = schema?.properties ?? {};
  const out = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === null || v === undefined) continue;
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (schema?.additionalProperties === false && !(k in named)) continue;
    out[k] = v;
  }
  return out;
}

async function runTool(session, id, params, { listTools, callTool }) {
  const name = params?.name;
  const tool = typeof name === "string" ? listTools().find((t) => t.name === name) : undefined;
  if (!tool) return { error: [-32602, `Unknown tool: ${name}`] };
  const given = params?.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
  // The declared limits are held here, once, before any handler runs: a handler never sees an argument its schema refuses.
  let bad = null;
  try {
    bad = Buffer.byteLength(JSON.stringify(given), "utf8") > MAX_ARGS_BYTES ? `arguments are too large (at most ${MAX_ARGS_BYTES} bytes)` : checkArguments(tool.inputSchema, given);
  } catch {
    bad = "arguments can't be read";
  }
  if (bad) return { result: { content: [{ type: "text", text: `${name}: ${bad}` }], isError: true } };
  const args = dropWhereClosed(tool.inputSchema, given);
  session.inFlight.set(id, true);
  try {
    const text = await callTool(name, args, { meta: params?._meta });
    return { result: { content: [{ type: "text", text: String(text) }] } };
  } catch (err) {
    // A tool's failure is the tool's answer (MCP: isError), never a protocol error.
    return { result: { content: [{ type: "text", text: String(err?.message ?? err) }], isError: true } };
  } finally {
    session.inFlight.delete(id);
  }
}

export async function handle(session, msg, ctx) {
  const { listTools, serverInfo, instructions } = ctx;
  if (msg?.parseError) return fail(null, -32700, "Parse error");
  if (Array.isArray(msg)) return fail(null, -32600, "Invalid request: batches aren't supported");
  const id = msg && typeof msg === "object" && "id" in msg ? msg.id : undefined;
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(id ?? null, -32600, "Invalid request");
  const { method, params } = msg;

  // Notifications: never answered.
  if (id === undefined) {
    // Only a request still running can be cancelled: a late cancel for a finished id
    // must not swallow the reply to a later request that reuses that id.
    if (method === "notifications/cancelled" && params && session.inFlight.has(params.requestId)) session.cancelled.add(params.requestId);
    return null;
  }
  const answer = async (fn) => {
    const r = await fn();
    // A request the client cancelled meanwhile gets no reply at all.
    if (session.cancelled.delete(id)) return null;
    return r;
  };

  if (method === "initialize") {
    session.legacyVersion = negotiateLegacy(params?.protocolVersion);
    return ok(id, { protocolVersion: session.legacyVersion, capabilities: { tools: { listChanged: false } }, serverInfo, instructions });
  }

  const meta = params?._meta;
  if (meta && typeof meta === "object" && META_VERSION in meta) {
    const requested = meta[META_VERSION];
    if (!MODERN.includes(requested)) return fail(id, -32022, "Unsupported protocol version. Clients on 2025-11-25 or earlier: send initialize.", { supported: [...MODERN], requested });
    if (!meta[META_CAPS] || typeof meta[META_CAPS] !== "object") return fail(id, -32602, `Missing _meta["${META_CAPS}"]`);
    const stamp = { _meta: { [META_SERVER]: serverInfo } };
    switch (method) {
      case "server/discover":
        return ok(id, { resultType: "complete", supportedVersions: [...MODERN], capabilities: { tools: {} }, instructions, ttlMs: TTL_MS, cacheScope: "private", ...stamp });
      case "tools/list":
        return ok(id, { resultType: "complete", tools: listTools(), ttlMs: TTL_MS, cacheScope: "private", ...stamp });
      case "tools/call":
        return answer(async () => {
          const r = await runTool(session, id, params, ctx);
          return r.error ? fail(id, ...r.error) : ok(id, { resultType: "complete", ...r.result, ...stamp });
        });
      default:
        return fail(id, -32601, `Method not found: ${method}`);
    }
  }

  if (method === "ping") return ok(id, {});
  if (!session.legacyVersion) return fail(id, -32602, NO_ERA_TEXT);
  switch (method) {
    case "tools/list":
      return ok(id, { tools: listTools() });
    case "tools/call":
      return answer(async () => {
        const r = await runTool(session, id, params, ctx);
        return r.error ? fail(id, ...r.error) : ok(id, r.result);
      });
    default:
      return fail(id, -32601, `Method not found: ${method}`);
  }
}
