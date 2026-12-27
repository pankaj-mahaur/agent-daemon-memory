# Prep documents

Read when: the prepare stage of the route starts, or one of its documents changes.

## Before writing

1. Read the dependency manifest, the top-level layout and the related code.
2. Ask the three to five questions with the biggest effect, such as who signs in, what data is kept, which screens or platforms count, or how much load to expect. Put the answers in a decision table at the top of the plan.

## Which documents

Write only what this change needs, in this order. Later ones refer to earlier ones.

1. Plan.
2. Interface contract, if a server side is touched.
3. State model.
4. Design tokens and visual spec, if a user interface is touched. Cover empty, loading, success, error, narrow screen and accessibility.
5. User-facing text. It is reviewed before code.

The plan always has: an execution order where each step can ship on its own, an out-of-scope list, and a security checklist (injection into rendered output, input validation, secrets, rate limits).

## Design document

Overview; architecture and data-flow diagrams; components with responsibility, interfaces and dependencies; data model; process flows; error handling; testing.

- Trace every requirement to a part of the design.
- Every call in a diagram uses an interface declared earlier in the document. Walk the arrows one by one; each mismatch is a finding to report.

## Rules

- Prose, tables and text diagrams. No code previews: they read as leave to build. No general best-practice essays, no "to be written later".
- Research is summarised inside the document it informs, not filed separately.
- A revision edits the same file. Drafts produced side by side get a distinct suffix.
- After any edit, ask for explicit approval again. Silence or a vague reply is not approval.
- Close with: paths written, locked decisions, open questions, recommended next step. No product code before approval.
