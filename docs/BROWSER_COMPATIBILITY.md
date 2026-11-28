# Browser compatibility

Evidence level: **automated, one Windows 11 machine (Intel i7-14700F), Playwright 1.65.1.** No physical phones or tablets,
no macOS/iOS/Android, no Bluetooth devices. See `REAL_DEVICE_CHECKLIST.md` for what remains. Do not read this table as "supported
on phones": viewport emulation checks layout, not touch hardware, audio stacks or OS interruptions.

## Engines tested

| Engine | Build | How | Result (2026-11-28) |
| --- | --- | --- | --- |
| Chromium | Google Chrome 158 (Playwright `chrome` channel) | `pnpm test:e2e` (full suite, fake capture device with a synthetic tone) | Full suite passes; this is the only engine with real-time audio verification |
| Firefox | 159.0 (Playwright build) | `ZEMA_BROWSER_MATRIX=1 pnpm exec playwright test --project=firefox tests/e2e/browsers.spec.ts` | Smoke suite 10/10 |
| WebKit | 27.2 (Playwright build, **Windows**) | same, `--project=webkit` | Smoke suite 10/10 — but this Windows WebKit build has **no Web Audio**, so only the graceful "audio not available" path was verified |

The smoke suite (`tests/e2e/browsers.spec.ts`) covers: core pages render without console errors, Amharic language switch persists,
the keyboard-operated virtual kebero responds, audio capabilities are reported honestly and microphone failure is recoverable, and
layout at 320 / 375 / 430 / 768 / 1024 / 1440 px (no horizontal scroll, correct navigation landmark, WCAG 2.2 target size ≥ 24 px).

## Capability notes

| Feature | Needs | If missing |
| --- | --- | --- |
| Live pitch/onset analysis | `getUserMedia`, `AudioContext` (or `webkitAudioContext`), `AudioWorklet`, Workers | The app says audio is unavailable and explains why; practice without a microphone (virtual instruments, theory) still works |
| Microphone | HTTPS or `localhost`, user gesture | Permission-denied and no-device messages with recovery steps (tested in Chromium) |
| Offline use | Service Worker, Cache Storage | App works online only; no data loss |
| Install to home screen | Manifest + Service Worker | Optional |
| Device-motion shaker | `DeviceMotionEvent` (iOS needs a permission tap) | Falls back to microphone/keyboard; **not verified on hardware** |
| Wake lock (long sessions) | Screen Wake Lock API | Silently skipped |

## Known gaps

* Safari on macOS/iOS with a real microphone and audio session: **unverified** (the Windows WebKit build cannot run Web Audio).
* Firefox microphone capture: layout and error paths tested; real-time analysis with a Firefox capture device not run.
* Mobile Chrome/Firefox/Safari on devices: **unverified**.
* Older browsers: the build targets evergreen browsers (ES2023, AudioWorklet); no legacy support is claimed.
