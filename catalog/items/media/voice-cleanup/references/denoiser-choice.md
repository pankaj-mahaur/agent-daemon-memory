# Choosing a denoiser

Read when: picking or swapping a denoiser.

| Problem | Try | Check |
|---|---|---|
| steady noise (fan, hum, hiss) | a neural speech denoiser with a capped attenuation, such as DeepFilterNet | word endings and soft consonants |
| the first one will not install | a light classic neural suppressor such as RNNoise | residual noise between words |
| heavy or changing noise | a stronger deep filtering model | warbling, swallowed syllables |
| room echo | denoisers remove little of it: say so; re-record, or try a dereverberation tool | tails after words |
| breaths, mouth noise | the breath pass | clipped word starts |

Run the denoiser in its own environment and record the versions that worked with the date, so a later render can reproduce it. Some tools change sample rate or length: compare sample counts with the input before using the output.
