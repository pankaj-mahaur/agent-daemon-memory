# Invariant sweep

Read when: a round finds problems only in earlier fixes.

Stop reviewing diffs. The fixes are patching cases, not the rule.

1. State one blunt invariant, for example: each path that writes checks who owns the record.
2. Assert its precondition as well.
3. Build the guarded set by listing from disk, not by typing it. The forgotten member is the one a typed list leaves out.
4. Find every place that uses the thing, not only the places in the diff.
5. Fix the places that break the invariant inside the agreed scope, at one shared point where possible. List those outside it and ask the user before widening the diff.
6. Test both sides: the allowed case passes and the denied case is refused.
7. Run {test command}, then give the sweep to one fresh reviewer.
