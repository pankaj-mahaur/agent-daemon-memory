# Next.js notes

Read when: the page is built with Next.js.

- Set title, description, canonical and social tags through the framework's metadata API.
- Use the image component with width and height (or fill with sizes) for every image.
- Hero image: from Next.js 16 the `priority` prop is deprecated in favour of `preload`; `preload` alone sets no fetch priority, so add `fetchPriority="high"` when needed. On older versions use `priority`. Check the installed version first.
- Render the page statically or cached unless it needs per-visitor data.
- Put structured data in a JSON-LD script tag, and escape the less-than character in the serialised JSON.
- Load third-party scripts late.
