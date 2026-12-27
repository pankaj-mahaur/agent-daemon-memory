---
name: ml-training-hygiene
description: "Use when writing or reviewing model training or evaluation code, or when loss is odd, identical runs differ, a resume fails or GPU memory runs out."
---
# ML training hygiene

Habits that keep training runs correct, repeatable and resumable. Use it when writing or reviewing a training loop, evaluation loop, model class or data loader, or when the loss looks odd, identical runs validate differently, a run will not resume, GPU memory runs out or training is slow. It does not cover schema design, session logs, serving or prompt work. For PyTorch calls see [the stack notes](references/pytorch-notes.md).

## Data before code

- Split into train, validation and test before fitting any statistic (scaler, vocabulary, imputation).
- Split by group or by time when rows are related, and check for duplicates across splits.
- Set a trivial baseline to beat. Keep the test set for the end; do not tune on it.

## Sanity run

- Overfit one small batch. If the model cannot, the bug is in the code or labels, not the hyperparameters.
- Check that the first loss is near what chance predicts.

## Model and loop

- Choose the device once, move the model once before the loop, move batches inside it. Do not hard-code an accelerator.
- Build layers and weights in the constructor, never in the forward pass. Note expected shapes and assert them at boundaries.
- Order per step: training mode, clear gradients, forward, loss, backward, unscale (with scaled mixed precision), clip, optimizer step, scheduler step where its docs say.
- Read a scalar from the loss only for logging; backward needs the tensor.
- In-place edits of values the backward pass needs raise errors or spoil gradients.

## Evaluation

- Switch to evaluation mode AND turn off gradient tracking. They are separate: the first changes dropout and normalisation, the second only stops recording. Switch back afterwards.
- Never drop the last batch in evaluation.
- With uneven batch sizes, average by sample count, not batch count.

## Repeatability and resume

- Seed the framework, numeric library, language generator, loader workers and shuffle generator. Seeds alone do not guarantee identical results; deterministic kernels help, at a speed cost.
- Checkpoint model, optimizer, scheduler, precision scaler, step, epoch and data position (or sampler state), random states and config as state, not as a whole pickled object. If the data position cannot be saved, checkpoint and restart at epoch boundaries.
- Treat a checkpoint from elsewhere as code: use the weights-only loader.
- Record per run: code version, data version, config, seed, metrics, hardware.

## Speed and memory

- Profile first, then try one at a time and compare results: loader workers, pinned memory with a GPU, mixed precision, gradient accumulation, activation checkpointing (spends compute to save memory), compilation.

## Cheap check

Run it before any long job, on a few fixed saved batches:

1. Train two steps and save the checkpoint.
2. Continue two or more steps, noting each loss and the final weights.
3. In a new process, load the checkpoint and run the same steps on the same batches.
4. Compare the later losses and the final weights.

The first loss after reload only proves the weights; a weights-only checkpoint shows up after the next optimizer step. Expect exact equality only with deterministic settings; otherwise allow a small tolerance.
