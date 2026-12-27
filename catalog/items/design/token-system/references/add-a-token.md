# Add a token

Read when: a new token is wanted after the system exists, or branches that touched tokens were merged.

## Checklist

1. Show that no existing token fits. A value within tolerance of one is that token.
2. Search all remote branches for the name.
3. Add the primitive if the raw value is new, then the semantic alias.
4. Update every place that must know it: tokens file, class-merging helper list, specimen, role doc.
5. Search the code for the name to confirm it is spelled the same everywhere.
6. Open the specimen and read the computed style in the browser.

## After a merge

In the tokens file, look for a name defined twice inside the same selector or theme block: the later definition wins with no warning. The same name in different theme blocks is expected.
