# Dark mode in Tailwind v4

Read when: the project uses Tailwind 4. Check the installed version first.

## Variant

By default `dark:` follows the system media query. For a class switch, declare a custom variant in the CSS:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

## Tokens

- Hold the colour values in ordinary custom properties, overridden under the dark selector.
- Map them to utilities in a theme block declared `inline`, so the override reaches the utilities.

## Libraries

With React and server rendering, a theme library that injects the pre-paint script is a reasonable choice. Component kits built on CSS variables need only the two variable sets.
