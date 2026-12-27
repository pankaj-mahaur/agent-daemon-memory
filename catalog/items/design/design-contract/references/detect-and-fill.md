# Detect and fill

Read when: you are filling a design contract from an existing project.

Read in this order and stop adding sections that have no evidence:

1. Style entry file: tokens, base rules, layers.
2. Theme configuration.
3. Font setup.
4. Component folder: which parts repeat.
5. Design documents, noting where they differ from the code.
6. Recent UI commits.
7. Recorded corrections from the user.

For each token note its file and role. Mark copies of token values (for example in a script or a data file) as mirrors of the source, so only the source is edited. List tokens scoped to one section of the product with that scope.

Propose the sections before writing them. Do not invent a token value: write "Fill in".

If a tool needs its own rules file, generate it from the contract; never hand-copy it. The default is the document plus one rule line that points to it. Make a separate project skill only if the user wants one and none exists.
