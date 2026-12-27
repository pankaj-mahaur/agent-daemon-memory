# three.js, react-three-fiber and raw WebGL

Read when: a long frame or a low idle rate traces to a 3D or WebGL layer. Check each call against the version in your lock file.

## three.js

- `renderer.compileAsync(object, camera, scene)` compiles ahead of the first draw. When `object` is a part of a larger scene, pass the full scene as the third argument so lights and fog are known.
- Lights are gathered from visible objects only. A light that starts hidden can force a recompile when it appears.
- `renderer.initTexture(texture)` uploads a texture before it is first needed.
- `renderer.debug.checkShaderErrors = false` in production: reading a program's error log waits for the compile to finish.
- Part of the driver's compile can still happen at the first real draw. If a stall remains, place it where nothing else is moving.
- Transmission materials add a render pass. Drop them where the background behind is plain.

## react-three-fiber

- Setting `scroll: false` in the `resize` prop of `Canvas` stops re-measuring on scroll. Keep the default if pointer events must follow the canvas position.
- Add `offsetSize: true` to `resize` when a parent scales the canvas with a CSS transform.
- In `useFrame`, do reads in a callback that runs earlier than the writes. A positive priority takes over rendering, so use negative or zero values for ordering only.
- `frameloop="demand"` renders only when props change or you call `invalidate()`.

## Raw WebGL

- `KHR_parallel_shader_compile` lets you poll for completion instead of blocking on the link status.
- Antialiasing for one small object: render it to its own small multisampled target and copy it over, rather than multisampling the whole canvas. Give a canvas no depth buffer it does not use.
- To find blocking calls, wrap the context methods, time each, and log any above about 15 ms with the program or texture name.
