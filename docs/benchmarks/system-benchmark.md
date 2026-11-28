# System benchmark (synthetic input)

Generated 2026-11-28T01:27:47.199Z by `tests/e2e/long-session.spec.ts`.

| | |
| --- | --- |
| OS | win32 10.0.22631 x64 |
| CPU | Intel(R) Core(TM) i7-14700F (28 threads) |
| Memory | 17 GB |
| Browser | Chromium 158.0.8127.37 |
| Input | Chrome fake capture device playing a synthetic 246.9 Hz harmonic tone (not a real voice) |

| Measure | Result | Target |
| --- | --- | --- |
| Start/stop cycles (12) → live media tracks / workers / audio contexts afterwards | 0 / 0 / 0 | 0 / 0 / 0 |
| 90 s session → live handles after stop | 0 / 0 / 0 | 0 / 0 / 0 |
| Heap growth over 90 s (after GC, 15 s warm-up excluded) | 0.7 MB (12.5 → 13.2) | < 20 MB |
| Main-thread long tasks (>50 ms) / over 200 ms / longest | 1 / 0 / 53 ms | ≤ 3 over 200 ms |
| Animation frame gap p50 / p95 / p99 | 6 / 6 / 6 ms (18891 frames) | p95 < 100 ms |

This measures resource hygiene and responsiveness of the real capture → AudioWorklet → worker → UI path with a synthetic
input. It does **not** measure acoustic round-trip latency (needs a loopback rig) or behaviour on phones.
