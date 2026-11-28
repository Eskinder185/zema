# Real-device validation checklist

**No physical-device testing has been done.** Everything in `BROWSER_COMPATIBILITY.md` came from desktop Chromium, Firefox and
WebKit builds driven by Playwright on one Windows machine with a fake capture device and viewport emulation. Emulation is not a
phone. Fill this in on real hardware and record the results in `CHECKPOINT.md` before claiming device support. Use
HTTPS (or `localhost`): browsers refuse the microphone elsewhere.

Record for every run: device model, OS version, browser and version, input device, output route (speaker / wired / Bluetooth),
date, tester.

## Matrix to cover (minimum)

| Device class | Examples | Done |
| --- | --- | --- |
| Android phone (Chrome) | a low-end and a recent model | ☐ |
| iPhone (Safari, standalone PWA and tab) | one recent iOS | ☐ |
| iPad / Android tablet | | ☐ |
| Windows laptop (Chrome, Edge, Firefox) | built-in mic and USB mic | ☐ |
| macOS laptop (Safari, Chrome) | | ☐ |
| Bluetooth headset as input and output | | ☐ |

## Checks (per device)

1. **Install & offline** — page loads over HTTPS; install to home screen works; with airplane mode the app shell and a practice
   exercise still open; the offline storage panel shows sizes.
2. **Microphone permission** — prompt appears only after tapping *Start*; denial shows the recovery message; granting works; revoke
   in system settings mid-session → clear error, microphone indicator off.
3. **Capture quality** — tune a known reference (a tuning app, tuning fork or a held note): tuner reads within ≈ 10–15 cents; no
   echo/noise-suppression artefacts (analysis capture disables them — confirm the device honours it, note if not).
4. **Latency** — run *Calibrate latency* (click test) with speaker and then with Bluetooth; note the reported ms. For an honest
   measurement use a loopback (phone speaker → another phone/mic) and a video/audio editor; record the number, do not guess.
5. **Interruptions** — incoming call, switching apps, locking the screen, plugging/unplugging headphones, changing Bluetooth route:
   the app must pause/resume or explain, never freeze, and must release the microphone when backgrounded.
6. **iOS specifics** — audio starts only after a tap; ringer switch behaviour; PWA standalone mode keeps working; no Web Audio
   failure message in Safari.
7. **Touch & layout** — all practice controls ≥ 44 px, no horizontal scroll at 320 px width, text at 200 % zoom still usable,
   landscape works.
8. **Accessibility** — VoiceOver (iOS/macOS), TalkBack (Android) and NVDA/Narrator (Windows): sign in, open the tuner, start and
   stop practice, read results; keyboard-only on desktop; reduced-motion and high-contrast settings honoured.
9. **Long session** — practise 20 minutes: no growing delay, device not hot, battery use acceptable, no crash; check the heap in
   desktop devtools where possible.
10. **Real instruments** — with a *real* kebero/tsenatsil/begena/krar and an instructor present: do onsets and tuning readings match
    what the instructor hears? Record disagreements. Until this is done the instrument validation stays *synthetic-only*
    (`INSTRUMENT_VALIDATION.md`).
11. **Singing** — at least five singers (different voices, including a child/low voice if applicable) sing a known pattern; compare
    reported pitch and range estimates with a trained listener. Record recordings only with consent and **do not commit them**.

## Pass criteria for a "supported" label

A device is *supported* only if checks 1–9 pass without workarounds. List known problems in `KNOWN_LIMITATIONS.md`; do not hide them.
