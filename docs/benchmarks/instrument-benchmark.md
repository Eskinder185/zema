# Instrument benchmark (synthetic)

Generated 2026-11-26T03:45:26.077Z by `pnpm bench:audio` · zema.percussion-onset@1.0.0, zema.string-pitch@1.0.0

Conditions: Node v22.18.0; win32 10.0.22631; Intel(R) Core(TM) i7-14700F; sample rates 22.05/44.1/48 kHz.

> Synthetic signals. Not a validation of physical instruments. Real-instrument validation is still required (docs/INSTRUMENT_VALIDATION.md).

## Percussion onsets (aggregated over sample rates)

| Condition | Events | Precision | Recall | Median onset error (ms) | P95 (ms) | False positives |
|---|---|---|---|---|---|---|
| isolated strikes (500 ms apart) | 48 | 1 | 1 | 10.7 | 24.8 | 0 |
| isolated strikes, alternating heads | 48 | 1 | 1 | 10.8 | 24.8 | 0 |
| consecutive strikes (120 ms apart) | 72 | 1 | 1 | 10.7 | 21.1 | 0 |
| consecutive strikes (90 ms apart) | 72 | 1 | 1 | 11.1 | 22.9 | 0 |
| timing-shifted strikes (+45/−30 ms) | 48 | 1 | 1 | 11.3 | 23.4 | 0 |
| tempo change (accelerating) | 48 | 1 | 1 | 11 | 23.4 | 0 |
| strikes in noise (~20 dB SNR) | 48 | 1 | 1 | 10.7 | 24 | 0 |
| strikes in noise (~10 dB SNR) | 48 | 1 | 1 | 12.4 | 27.1 | 0 |
| strikes in noise (~3 dB SNR) | 48 | 1 | 1 | 13.3 | 27.1 | 0 |
| audio leakage (delayed 35 % copy) | 48 | 0.5 | 1 | 10.7 | 24 | 48 |
| silence | 0 | 0 | 0 | — | — | 0 |
| broadband noise only | 0 | 0 | 0 | — | — | 0 |

## Shake bursts

| Rate | Shakes | Found | Median error (ms) |
|---|---|---|---|
| 22050 Hz | 12 | 12 | 21.2 |
| 44100 Hz | 12 | 12 | 11.2 |
| 48000 Hz | 12 | 12 | 12 |

## Plucked-string pitch

- 27 synthetic plucks (82–880 Hz × 3 sample rates): median |error| 4.9 cents, p95 21.2 cents, 1 refused (no confident pitch), 0 octave errors.
- Detuned strings (injected → measured median): -50 → -49.2; -25 → -19.7; 25 → 28.1; 50 → 52.6 cents.
- Monophonic estimator on a three-string chord: {"hz":null,"confidence":0,"note":"A monophonic estimator must not be used to recognise chords; strum evaluation is timing-only."}
- Noise → no pitch: true; silence → no pitch: true.
- Four-pluck sequence: 4 detected, 4 with a confident pitch.

## Processing

Median 16.74 ms per second of audio (×60 real time), p95 18.78 ms/s.
