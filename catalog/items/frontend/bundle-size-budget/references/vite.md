# Bundle budget in Vite apps

Read when: the app is built with Vite. Checked against the plugin's README on 2026-12-24.

Add `rollup-plugin-visualizer` as a development dependency, keep it last in the plugin list, and turn on its gzip size option so the report matches a gzip budget.

```text
plugins: [react(), visualizer({ gzipSize: true })]
```

Build for production and open the generated report. Remove the plugin, or gate it behind an environment variable, if the report should not be written on every build.
