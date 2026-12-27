---
name: architecture-vocabulary
description: "Use when a design talk stalls because boundary, layer, service, interface or module means something else to each person, or a term such as seam, adapter or deep module needs a meaning."
---
# Architecture vocabulary

Read when: people disagree about a design and may only be disagreeing about a word.

Most of these words are vague because one box on a diagram can stand for four different lines in the real system. Ask which line is meant, and use a word that names only that one.

## Four kinds of boundary

| Boundary | Crossing it means | Precise words | How to see it |
|---|---|---|---|
| Code | calling something in another file or package | function, class, package | imports |
| Running | leaving the process: it can be slow, fail or answer twice | process, job, deployed service | what is started and restarted by itself |
| Data | reading or changing records someone else is responsible for | writer, reader, copy | which code writes each table or file |
| Team | needing other people to agree or release | the team that maintains it | who reviews and who is called at night |

The four often do not line up. Two "services" that write one table have a running boundary and no data boundary. A package that three teams edit has a code boundary and no team boundary. Naming the mismatch usually ends the argument.

## Words that need a second word

| Heard | Problem | Say instead |
|---|---|---|
| component | a screen part, a package or a server | the kind of thing, plus its name in the code |
| service | a class with that suffix or something deployed | "the class" or "the deployed service" |
| layer | a folder, or a rule about who may call whom | the rule: "screens never query the database" |
| API | the address, the code signature or the promise behind it | endpoint, signature or contract |
| dependency | needed to build, needed to start or needed to answer | "cannot build / start / answer without it" |
| coupled | true of any two parts that work together | what has to change together, and when |
| abstraction | praise or complaint, no content | what the caller no longer has to know |

A contract is wider than a signature. It also covers what happens on bad input, on repeats and on failure, and what callers were told they may rely on.

## Terms with a known origin

| Term | Meaning | Comes from |
|---|---|---|
| deep, shallow module | how much a module does for its users, set against how much they must learn to use it | John Ousterhout, *A Philosophy of Software Design* |
| seam | a spot where you can change what a program does without editing the code at that spot | Michael Feathers, *Working Effectively with Legacy Code* |
| port, adapter | the port is the conversation the application wants to have; the adapter translates it for one outside technology | Alistair Cockburn, ports and adapters |

Keep these for their original sense. A seam is not any boundary, and an adapter is not any wrapper.

## A yardstick for one module

Write the note that a new user of the module would need, as short as you can while keeping it true. Then compare it with the code.

- The note is short and the code does a lot: it earns its place.
- The note retells the code: the module hides nothing, and inlining it may be simpler.
- The note is full of "but first", "unless" and "remember to": users carry work that belongs inside.
- You cannot write it without naming who calls it: it is a piece of that caller, cut out.

When a module takes over work from smaller ones, the note also tells you which tests to write: one for each promise in it. An older test of an inner piece can go once a promise covers the same case.

## Settling a word

Take one sentence from the discussion and rewrite it with the precise words. If everyone still agrees with it, the dispute was about the word; if not, you have found the real question. Add a word to the project's glossary only when it has caused confusion twice. Finding out which part of the code to reshape is the job of <<item:architecture-review>>.
