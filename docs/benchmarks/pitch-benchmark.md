# Pitch benchmark (synthetic)

Generated 2026-12-04T01:16:15.257Z by `pnpm bench:audio` · tracker zema.pitch-tracker@1.1.0

Conditions: Node v22.18.0; win32 10.0.22631; Intel(R) Core(TM) i7-14700F. Frame 2048 samples at 48 kHz (≈42.7 ms; scaled per sample rate); hop 512 samples at 48 kHz (≈10.7 ms); decimation → ~16 kHz (integer factor, windowed-sinc FIR).

> Synthetic, noise-free unless stated. Not a measure of real-world singing accuracy.

| Algorithm | Category | Frames | Median |err| (cents) | P90 |err| | Voicing recall | False-positive rate | Octave-error rate | Processing ms (median / p95) |
|---|---|---|---|---|---|---|---|---|
| YIN | pure tone | 2430 | 0.2 | 1.9 | 1 | — | 0 | 0.207 / 0.313 |
| YIN | harmonic tone | 2430 | 0.1 | 2.8 | 1 | — | 0 | 0.207 / 0.31 |
| YIN | vibrato | 1233 | 19 | 28 | 1 | — | 0 | 0.207 / 0.303 |
| YIN | sweep | 834 | 20.4 | 21.2 | 1 | — | 0 | 0.207 / 0.306 |
| YIN | noise SNR 20 dB | 411 | 0.3 | 0.8 | 1 | — | 0 | 0.208 / 0.317 |
| YIN | noise SNR 10 dB | 411 | 2.7 | 1898.2 | 1 | — | 0.1314 | 0.217 / 0.304 |
| YIN | noise SNR 0 dB | 411 | — | — | 0 | — | — | 0.177 / 0.268 |
| YIN | clipping | 270 | 0 | 0 | 1 | — | 0 | 0.209 / 0.307 |
| YIN | silence | 270 | — | — | — | 0 | — | 0.003 / 0.004 |
| YIN | broadband noise | 270 | — | — | — | 0 | — | 0.168 / 0.261 |
| YIN | onset/offset | 389 | 0.1 | 0.2 | 1 | 0 | 0 | 0.191 / 0.3 |
| MPM | pure tone | 2430 | 0 | 0.1 | 1 | — | 0 | 0.29 / 0.394 |
| MPM | harmonic tone | 2430 | 0.1 | 1 | 1 | — | 0 | 0.29 / 0.402 |
| MPM | vibrato | 1233 | 12.5 | 17.8 | 1 | — | 0 | 0.29 / 0.394 |
| MPM | sweep | 834 | 12.6 | 13 | 1 | — | 0 | 0.291 / 0.514 |
| MPM | noise SNR 20 dB | 411 | 0.2 | 0.6 | 1 | — | 0 | 0.29 / 0.393 |
| MPM | noise SNR 10 dB | 411 | 1.8 | 8.3 | 1 | — | 0 | 0.291 / 0.395 |
| MPM | noise SNR 0 dB | 411 | — | — | 0 | — | — | 0.256 / 0.345 |
| MPM | clipping | 270 | 0 | 0.1 | 1 | — | 0 | 0.29 / 0.393 |
| MPM | silence | 270 | — | — | — | 0 | — | 0.003 / 0.004 |
| MPM | broadband noise | 270 | — | — | — | 0 | — | 0.251 / 0.341 |
| MPM | onset/offset | 389 | 0 | 0.1 | 1 | 0 | 0 | 0.247 / 0.375 |
