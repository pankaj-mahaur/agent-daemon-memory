# Making code testable

Read when: a test needs heavy setup or many mocks, or you cannot see how to test the behaviour at all.

Start from what hurts in the test, change that one thing in the code, then write the test again.

| What the test runs into | What to change in the code |
|---|---|
| It cannot swap out a network service, the clock or a random source | Let the caller hand that thing in; a default keeps normal callers as they are |
| It has to inspect an object after the call to learn what happened | Where the design allows, give the outcome back as the return value |
| A fake needs `if` branches to know which outside call it stands for | Put a separate, narrowly named function in front of each outside operation |
| Setup walks through several layers that only forward the call | Fold those layers away, or test where a decision is made |
| You want to call a private helper directly | Reach it through its public caller, or move it to a module of its own |
| You are about to replace your own class with a mock | Run the real one; keep fakes for things outside your control, and prefer a test database over a faked one |
