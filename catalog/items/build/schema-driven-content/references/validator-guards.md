# Validator guards

Read when: you add or change a content check.

## Coverage

- It reads every field that can carry a link, nested ones too.
- It and the build read the same files. A green validator with a red build usually means they see different things.
- A catalogue or list of keys does not count as a use of those keys.

## Where rules live

Some schema layers skip a rule that compares fields when it sits on the outermost object of a collection. Test this on your versions; if skipped, move the rule to the validator or one level down.

## Proof

- For each rule, feed one broken record to a copy of the content and read the error. A rule never seen to fail is not a check.
- Keep share images small; about 300 KB is a working ceiling.
