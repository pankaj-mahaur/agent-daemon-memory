---
name: dictation-restate
description: "Use when a request is dictated, comes out garbled, doubled or in mixed languages. Works out what you meant, restates it, flags each guess, then acts or asks about the one doubtful word."
---
# Dictation restate

A dictated or slip-ridden message can still be exact about what it wants. Recover that, show your reading in two lines, then act.

A dictated message cannot easily begin with a slash command. So once this item has been invoked in a session, apply it to every later dictated message in that session.

## When to use

- Words look like nonsense but sound like a tool, file or project in current use.
- A long run-on holds several requests, with full stops mid-phrase and repeated words.
- Speech arrives in the wrong script or mixes languages.

## Not for

- Plainly typed requests: answer them without echoing.
- Tidying dictated text to send to someone else: use <<item:dictation-edit>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | glance |
| scope | brief |
| roles | none |
| gate | per-action |
| isolation | none |

1. Read the whole message before choosing how to work. A rule such as "only plan" or "one part at a time" often comes last.
2. Sound out odd words against what is in play: tool and project names, version control and release words. Read text in the wrong script phonetically. Consult a mishear list if there is one. Ignore doubled words and stray periods.
3. Split it into separate asks and number them if more than one: a reaction to the last result, what is wrong, the main task, riders, working rules. Keep an example apart from the instruction; it shows the kind of thing wanted, not the whole request.
4. Restate in at most two lines, verb first, in the language of the conversation.
5. Mark every guess: "I read X as Y". One word from the user then corrects it.
6. If the reading is solid and easy to undo, start at once. If one doubtful word changes what gets done, ask about that word only and wait. If a delete, spend or publish rests on your reading, state the exact action and wait for a yes. With two outward actions, confirm the later, riskier one after the first has been checked.
7. A limit said once ("be careful", "delete nothing", "leave live data alone") binds every later step.
8. Correct typos silently. Add a mapping to the mishear list only after the user confirms or corrects it.

## Stops

- A destructive or costly action hangs on a word you guessed.
- Two readings lead to different work and neither is clearly likelier.

## Done means

- Every ask in the message was done, answered or listed as waiting.
- Every guess was visible to the user.
- Recurring mishearings, with the meaning the user settled, were handed to wrap-up.

## Failure modes

- Researching a mangled name as if it were something new.
- Answering the first ask and dropping the rest.
- Taking a word from another language for the English word it looks or sounds like, without checking it against the rest of the sentence.
- Taking a garbled token for a new instruction.
- Asking for the whole message again.
