// Does a sentence out of a prompt still mean the same to someone who never saw the conversation? Only then is it worth a lasting note.
//
// The classifier (classify.mjs) hears that the user corrects or rules something. In real prompts most of those sentences live off the
// conversation: "keep that in mind for next time", "do it in all three", "stop that for now", "only the second one". Stored as notes they come
// up in every later session and say nothing. So this looks at the sentence alone, English and Hinglish, and says no when in doubt: a rule that
// was missed can be said again or typed with /remember; a note that says nothing has to be found and forgotten.

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_./:@#+-]*/gu;
/** Tied to the moment: its time. */
const NOW = /^(?:now|and now)\b|\b(?:right now|for now|now (?:please|go|do|then)|today|tonight|tomorrow|yesterday|currently|right away|for the moment|this time|abhi|aaj|kal|filhal)\b/i;
/** Or the state of the work and its order: fine inside a sentence that says "always". */
const ORDER = /\b(?:until i|till i|once (?:this|that|you|the|it|these)|after (?:this|that)|again|already|still|first of all|then we|(?<!se )(?:pehle|phele)|fir|phir|ab|bas|dobara|yet|earlier|pls|please)\b/i;
/** A stand-in for something said before, not followed by the thing itself. */
const POINTS =
  /\b(?:it|its|them|they|those|these|one|ones|such|same|above|below|there)\b|\b(?:this|that)\b(?! (?:project|repo|repository|codebase|code base|app|team|company|package|library|folder|workspace|machine|computer|laptop)\b)|\b(?:ye|yeh|ise|isse|isko|iska|iski|iske|usko|uska|uski|uske|inko|inka|unko|unka|vo|wo|woh|waala|wala|wali|waali|yahi|yhi|wahi|yha|yaha|vaha|waha|isme|usme|is|us)\b(?=[^.]*\b(?:karo|kardo|krdo|karna|karke|hai|h|hain|ho|mat|do|dena|kro|rakho|rakhna)\b)/i;
/** A rule in the sentence's own words. */
const LASTS =
  /\b(?:always|never|from now on|going forward|every time|each time|whenever|by default|in general|as a rule|hamesha|hamersha|humesha|ab se|aage se|kabhi|kiya karo|kiya kro|liya karo|diya karo|rakha karo|likha karo|chalaya karo|karte hai|karte hain|prefer|instead of|rather than)\b|\bdon'?t ever\b/i;
const NOT_X = /,? (?:not|instead of|rather than|never|nahi|na ki) /i;
/** What a sentence that rules something begins with, politeness aside. */
const RULES =
  /^(?:(?:always|never|don'?t|do not|use|using|run|keep|write|name|call|put|store|commit|push|deploy|test|prefer|avoid|format|log|import|add|update|remove|ask|check|only|no|our|the|we|my|all|every|each|in|on|for|when|whenever|before|after|if|from now on|spawn|reply|answer|explain|talk|tests?|commits?|branches|errors?|files?|names?|ports?|api|staging|production|har)\b(?! (?:know|think|see|have|understand|worry|hurry)\b))/i;
const BAN = /^[^.]{3,}\bmat\b (?:\S+ )?(?:karo|karna|kro|kariyo|use|likho|chalao|dalo|banao)\b/i;
const TELLS =
  /^(?:i|i'm|i am|i'll|i've|you|he|she|yes|yeah|yep|yup|ok|okay|haan|han|ha|and|or|aur|so|but|also|well|like|nice|good|great|sorry|thanks|bro|bhai|hey|hello|let me|let's|lets|there|it|they|what|why|how|can|could|would|should|did|do you|does|is|are|was|were|maybe|not)\b/i;
/** The sentence before it is about something else: "refactor this, I prefer early returns". */
const PART = /(?:[,;:]|\bbecause|\bsince) (?=(?:we|our|i prefer|i always|i never|always|never|use|only|in this (?:project|repo|codebase))\b)/i;
const NOISE = /\[(?:image|pasted|screenshot)\b|^\W*https?:\/\/|[\u2b50\u2713\u2705\u274c\u2192]|\bline \d+:|#\d+\b|\?\s*$/i;

const CLEAR_WHY = new Set(["prohibition", "x-not-y", "convention", "fact"]);
const EMPTY = /^(?:the|and|for|with|from|all|any|not|don'?t|never|always|only|also|you|your|use|using|keep|make|sure|let|put|get|set|see|run|start|stop|update|do|does|karo|mat|par|aur|sab|kaam|than|then|when|before|after|next|time)$/i;

/** Does the sentence lean on something said before? A stand-in is fine once the sentence itself has named what it stands for. */
function dangles(s) {
  const m = POINTS.exec(s);
  if (!m) return false;
  return (s.slice(0, m.index).match(WORD) ?? []).filter((w) => w.length > 2 && !EMPTY.test(w)).length < 2;
}

/** -> true when the sentence can be a note by itself. `why`: what the classifier heard in it. */
export function standsAlone(sentence, { why = null } = {}) {
  const s = String(sentence ?? "").replace(/\s+/g, " ").trim();
  if (!s || NOISE.test(s)) return false;
  const n = s.match(WORD)?.length ?? 0;
  const rest = s
    .replace(/^(?:(?:no|nope|nah|nahi|actually|wrong|stop|i (?:already )?told you|i said|remember|note|please|pls|and|that's how)\b[\s,:.!-]*(?:that |to |ki )?){1,2}/i, "")
    .replace(/[\s,]*\b(?:please|pls)\W*$/i, "")
    .trim();
  const lasts = LASTS.test(s);
  if (dangles(rest)) return false;
  if (NOW.test(rest)) return false;
  if (!lasts && ORDER.test(rest)) return false;
  // How the user wants to be answered: "reply short" is complete.
  if (why === "communication") return n >= 2 && n <= 14;
  // Short enough to be one rule; long enough to name what it is about.
  const tool = /^(?:use|run) (?!(?:agents?|workflows?|subagents?|them|that|this|both|all|it)$)[\w@./:-]{3,40}$/i.test(rest);
  if (tool || /^no (?!(?:one|need|problem|idea)\b)[a-z-]{3,20}s\b/i.test(s)) return true;
  if (n < 3 || n > 32) return false;
  if (TELLS.test(rest) && !/^(?:i(?:'d| would)? (?:rather|prefer|want|like|always|never)|you (?:should|must)(?:n't| not| never| always)?)\b/i.test(rest)) return false;
  if (/^(?:don'?t|do not) (?:know|think|see|have|understand|worry|hurry)\b/i.test(rest)) return false;
  // "the /reports/ only": a choice between things that were on the table.
  if (n < 6 && /\bonly$/i.test(rest)) return false;
  return lasts || NOT_X.test(` ${rest} `) || RULES.test(rest) || BAN.test(rest) || (CLEAR_WHY.has(why) && n >= 4);
}

/** The sentence, or the part of it that stands alone ("refactor this, I prefer early returns" gives the second half), or null. */
export function lastingPart(sentence, o = {}) {
  if (standsAlone(sentence, o)) return sentence;
  const s = String(sentence ?? "");
  const m = PART.exec(s);
  if (!m) return null;
  const part = s.slice(m.index + m[0].length).trim();
  return standsAlone(part, o) ? part : null;
}
