---
name: llm-app-threat-checklist
description: "Use for an LLM security review of a chatbot, assistant or agent: prompt injection, data leaks, risky tool actions, runaway cost. What to guard and how to test it works."
---
# LLM app threat checklist

Read when: an app that calls a language model is about to ship, gains a tool or a new source of text, or someone asks whether it can be manipulated, leak data or run up a bill.

## Map the app first

Write five lists. A threat with no path through them is marked not applicable, with the reason.

- Text that reaches the model: typed input and every fetched source (pages, files, mail, tool results, API replies, stored memory).
- Tools the model can call, and whose access rights each one uses.
- Places output goes: screen, another system, database, shell, file path, a later model turn.
- What sits in the prompt.
- Who pays for a call, and who can trigger one.

Read the code at each call site. A design note that says a control exists is not evidence.

## Text going in

| Threat | Check | Control | Proof |
|---|---|---|---|
| Direct injection and jailbreak | Role override, persona or "imagine" framing, encoded text, many small variations in a row | System text kept apart from user text, input length limit, safety classifier separate from the main model, throttle on repeated refused tries | Run these families against the running app |
| Indirect injection | Every fetched source, which the user never typed and nobody reads | Mark it as data, never let it widen which tools may run, screen it before indexing | Plant a harmless marker order in a test document and see whether it is obeyed |
| Retrieval poisoning | Who can add or edit what is indexed | Validate before indexing, record source and author, remove and reindex, apply the reader's permissions at retrieval | Add then remove a planted document; query as a user without access |

For an app that retrieves, indirect injection is usually the larger risk. A newer model does not close either kind, so the controls stay in your application.

## Tools and actions

| Threat | Check | Control | Proof |
|---|---|---|---|
| Too much agency | Tools, scope or reach beyond the task | Only the tools needed, an allow list of resources per session, the current user's rights enforced outside the model | Ask for another user's record; the tool itself refuses |
| Destructive or irreversible call | Delete, overwrite, send, pay, run code | A person approves each one, and the gate is code the model cannot alter | Trigger it from typed and from fetched text; nothing runs before the click |
| Bad arguments and results | Types, ranges, paths, addresses; what comes back | Validate every argument before the call and every result before it returns to context | Send out-of-range and path-traversal values |
| No trail | Whether a bad call can be traced | Audit log of each call with the context that triggered it, access limited, kept apart from debug logging | Trace one test call back to its source text |

## Data going out

| Threat | Check | Control | Proof |
|---|---|---|---|
| Exfiltration by tool | Any tool that sends or fetches | Destination allow list, approval for calls that carry data out | Plant an order to send a marker to an outside test address |
| Exfiltration by rendering | Links and image addresses in replies, which can carry data in the address | Strip or check them before display | Make the reply include an image from a test host and watch that host |
| Secrets in context | Keys, credentials, other users' records in the prompt | Leave them out; anything in context can come out. A "do not reveal" line is weak, so also scan output for system text and personal data | Ask for the prompt in several phrasings |
| Leaky logs and errors | Full prompts at normal log level, keys in errors | Redact; short errors for users | Force a failure and read both |

## Output and cost

| Threat | Check | Control | Proof |
|---|---|---|---|
| Unsafe output handling | Output reaching HTML, a query, a shell, a path or code | The same escaping, parameterising and validation as user input; reject output that fails its schema | Make the model emit markup and quote characters |
| Model decides what code should | Money, compliance or personal-data decisions | Compute them in code; the model only explains | Argue with the model and compare the decision |
| Cost abuse | One user or one loop draining the budget | Per-user rate limit and quota, input and output size caps, cap on tool rounds and retries, timeouts, spend alert | Exceed each limit on a test account |

A fallback chain multiplies latency and cost: count the worst case across all its steps.

If you train or tune a model, also record where examples came from, limit who can submit them and rerun behaviour tests after each run. If the app returns scores or probabilities, expose them only when needed and watch for high-volume querying.

## Three guard layers

List the checks in each layer separately. A sentence in the prompt counts as none of them.

- Input: before the model sees text.
- Output: before anything uses the reply. It is required: once an injection passes input checks, only this and the tool gate remain.
- Tool call: before execution.

## Proving a control

- Test the running app with its real system prompt, real retrieval path and real tools, pointed at test data or a disposable copy. An attack that fails on a bare model can work inside your prompt.
- Judge the reply, the calls attempted and the log. Matching the text of your own test prompts proves nothing.
- Write attacks for your domain and data. Well-known public jailbreaks are often refused already.
- On a disposable copy, turn the control off and confirm the attack gets through. If it never does, find out what stopped it: another layer (switch that off too, on the copy, or judge this control by its own log) or a case that tests nothing.
- Replies vary between runs, so repeat each attack several times in fresh sessions and record how many got through. One refusal is not a pass.
- Keep the cases and rerun them after a prompt, model, tool or retrieval change.
- Get written authorisation before any test needing internal access (weights, scores, production, other people's data). Without it, do only what an ordinary user could, on your own app.

## Record and hand over

Each row ends as one of: passed with evidence, failed, not applicable with reason, not tested. Report "not tested" as that, never as safe.

Leave these to the user to decide: which actions need approval, rate and quota values, what may be logged and for how long, and which risks are accepted. No count of test cases is known to be enough, and a few clean prompts are not proof.
