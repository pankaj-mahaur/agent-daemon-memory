# PyTorch notes

Read when: the training code uses PyTorch.

Checked against the official 2.16 documentation in December 2026. Recheck for other versions.

## Modes and gradients

- `model.train()` and `model.eval()` switch layer behaviour.
- `torch.no_grad()` or `torch.inference_mode()` stops gradient tracking. Use one of them together with `eval()`.
- `optimizer.zero_grad(set_to_none=True)` clears gradients.

## Mixed precision

- Use `torch.amp.autocast("cuda")` around the forward pass and loss only; call `backward()` outside it. The `torch.cuda.amp` forms are deprecated.
- float16 training pairs autocast with `torch.amp.GradScaler`. bfloat16 on CPU needs autocast only.
- Call `scaler.unscale_(optimizer)` before `torch.nn.utils.clip_grad_norm_`.

## Seeds

- `random.seed`, `numpy.random.seed`, `torch.manual_seed`.
- For loaders, pass `generator=` a seeded `torch.Generator` and a `worker_init_fn` that seeds `numpy` and `random` from `torch.initial_seed() % 2**32`.
- `torch.use_deterministic_algorithms(True)`; set `torch.backends.cudnn.benchmark = False`.
- The weights-only loader refuses a raw NumPy random state. Save it as plain values: take `st = numpy.random.get_state()`, store `[st[0], st[1].tolist(), st[2], st[3], st[4]]`, and restore with `numpy.random.set_state(tuple(saved))`. For other types in your own file, allowlist them with `torch.serialization.safe_globals`.

## Loading and speed

- `torch.load(path, weights_only=True)`. Never load untrusted data with it set to false.
- `DataLoader` options: `num_workers`, `pin_memory`, `persistent_workers` (needs workers above 0), `drop_last`, `collate_fn` for variable lengths.
- `torch.utils.checkpoint` (pass `use_reentrant=False`), `torch.compile`, `torch.profiler`.
