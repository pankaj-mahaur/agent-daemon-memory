// Which cases of an item's trigger set the search index learns from, and which stay unseen.

/** The order of the cases decides the split, so a case added later moves no other one. */
export const splitOfCase = (i) => (i % 5 < 3 ? "train" : "test");

/**
 * An item's example questions: the find cases of its train split. Never a not case, which is another item's
 * question, and never a test case, which must stay unseen to say anything.
 */
export function exampleQuestions(item) {
  const cases = Array.isArray(item.trigger?.cases) ? item.trigger.cases : [];
  return cases.filter((c, i) => splitOfCase(i) === "train" && c?.expect === "find" && typeof c.q === "string").map((c) => c.q);
}
