# Pitch benchmark (synthetic)

Generated 2026-11-25T22:55:01.937Z by `pnpm bench:audio` · tracker zema.pitch-tracker@1.0.0

Conditions: Node v22.18.0; win32 10.0.22631; Intel(R) Core(TM) i7-14700F. Frame 2048 samples at 48 kHz (≈42.7 ms; scaled per sample rate); hop 512 samples at 48 kHz (≈10.7 ms); decimation → ~16 kHz (integer factor, windowed-sinc FIR).

> Synthetic, noise-free unless stated. Not a measure of real-world singing accuracy.

| Algorithm | Category | Frames | Median |err| (cents) | P90 |err| | Voicing recall | False-positive rate | Octave-error rate | Processing ms (median / p95) |
|---|---|---|---|---|---|---|---|---|
| YIN | pure tone | 2430 | 0.2 | 1.9 | 1 | — | 0 | 0.211 / 0.311 |
| YIN | harmonic tone | 2430 | 0.1 | 2.8 | 1 | — | 0 | 0.211 / 0.305 |
| YIN | vibrato | 1233 | 19 | 28 | 1 | — | 0 | 0.216 / 0.594 |
| YIN | sweep | 834 | 20.4 | 21.2 | 1 | — | 0 | 0.214 / 0.327 |
| YIN | noise SNR 20 dB | 411 | 0.3 | 0.8 | 1 | — | 0 | 0.216 / 0.32 |
| YIN | noise SNR 10 dB | 411 | 2.7 | 1898.2 | 1 | — | 0.1314 | 0.212 / 0.299 |
| YIN | noise SNR 0 dB | 411 | — | — | 0 | — | — | 0.011 / 0.02 |
| YIN | clipping | 270 | 0 | 0 | 1 | — | 0 | 0.207 / 0.308 |
| YIN | silence | 270 | — | — | — | 0 | — | 0.003 / 0.005 |
| YIN | broadband noise | 270 | — | — | — | 0 | — | 0.006 / 0.012 |
| YIN | onset/offset | 389 | 0.1 | 0.2 | 1 | 0 | 0 | 0.197 / 0.3 |
| MPM | pure tone | 2430 | 0 | 0.1 | 1 | — | 0 | 0.291 / 0.396 |
| MPM | harmonic tone | 2430 | 0.1 | 1 | 1 | — | 0 | 0.29 / 0.392 |
| MPM | vibrato | 1233 | 12.5 | 17.8 | 1 | — | 0 | 0.293 / 0.425 |
| MPM | sweep | 834 | 12.6 | 13 | 1 | — | 0 | 0.287 / 0.392 |
| MPM | noise SNR 20 dB | 411 | 0.2 | 0.6 | 1 | — | 0 | 0.29 / 0.381 |
| MPM | noise SNR 10 dB | 411 | 1.8 | 8.3 | 1 | — | 0 | 0.291 / 0.416 |
| MPM | noise SNR 0 dB | 411 | — | — | 0 | — | — | 0.009 / 0.019 |
| MPM | clipping | 270 | 0 | 0.1 | 1 | — | 0 | 0.29 / 0.494 |
| MPM | silence | 270 | — | — | — | 0 | — | 0.003 / 0.004 |
| MPM | broadband noise | 270 | — | — | — | 0 | — | 0.006 / 0.013 |
| MPM | onset/offset | 389 | 0 | 0.1 | 1 | 0 | 0 | 0.253 / 0.479 |
