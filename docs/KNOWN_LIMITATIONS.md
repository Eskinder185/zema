# Known limitations

Honest, current list (2026-11-28). The feature registry (`docs/feature-registry.json`) holds the per-feature limitations; the
production readiness report (`PRODUCTION_READINESS.md`) classifies them.

## Evidence limits (largest)

1. **No real recordings, instruments or devices were used.** All accuracy numbers are synthetic (`AUDIO_BENCHMARK_REPORT.md`). No
   claim is made about real voices, children, a kebero, tsenatsil, begena or krar. Protocols: `INSTRUMENT_VALIDATION.md`,
   `REAL_DEVICE_CHECKLIST.md`.
2. **No physical phone testing**; Safari/iOS audio unverified (the available WebKit build has no Web Audio).
3. **Acoustic latency never measured** (no loopback rig). Compensation is calibration-based and click-based.
4. **Coaching rules are not validated with learners.** Thresholds are engineering judgements.

## Content limits

5. **No lessons, repertoire, lyrics, reference recordings or qenet/Yaredic interval sets are shipped.** Ge'ez, Ezel and Araray modes
   are intentionally undefined until experts define them. The curriculum and exercise text await instructor review; the Amharic
   translation awaits native-speaker review. Reference sources are secondary and unverified.
6. **Begena/krar tunings are user-defined**, not presented as the tradition's standard. Chords are not detected.
7. **Ethiopian modal scoring uses user-/expert-supplied scales only**; 12-TET judgement is never applied to qenet by default.

## Software limits

8. **Hosted authentication is unverified against a real Supabase project** (email/password only; no MFA, social login or password
   reset UI). Development auth exists only in dev/test.
9. **The S3/R2 storage adapter has never touched a real bucket.** Local filesystem storage is the tested path.
10. **Docker images were never built and the compose stacks never run** (no Docker engine available). CI/CD workflows have never run
    (no remote repository). Expect first-deployment fixes.
11. **The rate limiter and login lockout are per process**, in memory; with several API replicas use an edge limiter too.
12. **Account deletion keeps content you published** (attributed to a deleted account) and removes the rest; backups retain data for
    up to 14 days (default).
13. **Redis queue backend was verified with a fake only**; the PostgreSQL queue is the verified default.
14. **AI helper** was tested against local fakes; no real provider contacted. It is optional and never needed.
15. **No source separation or GPU model ships**; the GPU worker profile is untested.
16. **Offline use** covers the app shell, exercises and local practice; imports and sign-in need a connection. PWA behaviour verified
    in Chrome only.
17. **Browser support is evergreen only** (AudioWorklet required for live analysis).
18. Pitch tracking: YIN made octave errors at 10 dB SNR in synthetic noise (guarded by the combined decision and insufficient-
    evidence handling); nothing is reported at ≤ 0 dB SNR. Echo/speaker bleed can create extra percussion events.

## Legal / policy limits

19. Privacy policy and terms are **drafts for legal review**; no compliance claim (GDPR, COPPA, CCPA, etc.). Minimum age undefined.
20. **No software licence has been chosen**; no security audit by a third party; dependency licences as declared by packages.
21. Logs retention period and takedown contact are for the operator to define.
