// The data files that ship gzip-compressed (their names end .gz), and the one way they are written and read.
import { gunzipSync, gzipSync } from "node:zlib";

/** The most the files of one catalog may unpack to. */
export const UNPACKED_MAX = 16 * 1024 * 1024;

export const isPacked = (name) => name.endsWith(".gz");

export function pack(bytes) {
  const out = gzipSync(bytes, { level: 9 });
  // The header byte that names the writing system: "unknown", so no system's build differs by it.
  out[9] = 255;
  return out;
}

/** Throws on bytes that are not whole gzip data, or that hold more than `max` bytes. */
export function unpack(bytes, max = UNPACKED_MAX) {
  if (max < 1) throw new RangeError("nothing more may be unpacked");
  return gunzipSync(bytes, { maxOutputLength: max });
}
