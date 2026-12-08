// Lesson lines in memory files (recall-files.mjs): no imports, so the light ./text entry can use it.

// The lesson line appendToMemory writes (metrics.mjs FILE_LINE): "- **type** (conf 0.80): text".
const LESSON = /^-\s+\*\*[a-z-]+\*\*\s+\(conf\s+\d+(?:\.\d+)?\)\s*:/;
const EVIDENCE = /^\s+>\s?/;

/** The file's text without lesson lines and the evidence lines under them. */
export function withoutLessons(text) {
  const out = [];
  let inLesson = false;
  for (const line of String(text ?? "").split(/(?<=\n)/)) {
    if (LESSON.test(line)) {
      inLesson = true;
      continue;
    }
    if (inLesson && EVIDENCE.test(line)) continue;
    inLesson = false;
    out.push(line);
  }
  return out.join("").replace(/\n{3,}/g, "\n\n");
}

