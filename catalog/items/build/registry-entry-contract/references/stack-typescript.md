# TypeScript closed sets

Read when: the registry or set is written in TypeScript.

## One source

Declare the values once, derive the rest. `satisfies` needs TypeScript 4.9 or later.

```ts
export const SIZES = ["small", "medium", "large"] as const;
export type Size = (typeof SIZES)[number];
export const SIZE_LABEL = {
  small: "Small",
  medium: "Medium",
  large: "Large",
} as const satisfies Record<Size, string>;
export const ALLOWED_SIZES: ReadonlySet<string> = new Set(SIZES);
```

The union cannot differ from the array, and a member without a label fails the type check. The server validates against `ALLOWED_SIZES`.

## When the union must be declared apart

Use a record keyed by the union, such as the label map above with `satisfies Record<Size, string>`: a missing key is an error. An array typed as `Size[]` is not a check, since it may leave members out.

A value export in a `.d.ts` file has no runtime code behind it: put the array in a normal module.
