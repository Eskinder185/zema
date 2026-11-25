# Reference pipeline benchmark (synthetic)

Generated 2026-11-25T23:42:19.798988+00:00 by `pnpm bench:audio` · zema.pyin@1.0.0 via zema.reference-pipeline@1.0.0

Conditions: {'python': '3.13.18', 'machine': 'Windows 11 AMD64', 'processor': 'Intel64 Family 6 Model 183 Stepping 1, GenuineIntel', 'analysis_sr': 16000, 'hop': 160, 'note': 'Synthetic signals. Not a measure of real-world singing accuracy.'}

> Synthetic signals. Not a measure of real-world singing accuracy.

| Category | Cases | Median of median error (cents) | Worst case median | Mean voiced ratio | Octave errors |
|---|---|---|---|---|---|
| harmonic tone | 21 | 0.63 | 0.66 | 1.0 | 0 |
| noise SNR 0 dB | 3 | 9.39 | 9.39 | 0.93 | 0 |
| noise SNR 10 dB | 3 | 0.63 | 0.63 | 1.0 | 0 |
| noise SNR 20 dB | 3 | 0.63 | 0.63 | 1.0 | 0 |
| pure tone | 21 | 0.63 | 10.69 | 1.0 | 0 |
| silence | 3 | None | None | 0.0 | 0 |
| vibrato ±40c | 21 | 20.63 | 20.67 | 1.0 | 0 |

Throughput: 60.2 s of audio analysed in 2.44 s (×24.7 real time) on the machine above.
