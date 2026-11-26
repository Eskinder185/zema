# Audio Engine Specification

Applies to `packages/audio-engine` (browser, TypeScript) and
`packages/audio-engine/py/zema_audio` (server, Python).

## 1. Goals

Real, deterministic, private analysis of a learner's voice and instruments;
graceful behaviour on every browser condition; reproducible results tied to
algorithm versions.

## 2. Timebase (normative)

- **Authoritative clock: the AudioContext sample clock.** The AudioWorklet
  stamps each analysis block with `currentFrame` (absolute sample index of the
  block's first sample).
- Context time: `t = frameIndex / sampleRate` (equivalent to `AudioContext.currentTime`).
- Session time: `(frameIndex − session.startFrame) / sampleRate`, where
  `startFrame` is the first block received after `start()` (`AudioTimebase`).
- Server analysis: seconds from the first sample of the file;
  frame `i` → `i · hop_length / sample_rate` (centre-aligned, `center=True`).
- `requestAnimationFrame` and `performance.now()` only schedule drawing of
  already-timestamped data. `contextTimeToPerformanceTime()` maps for UI only.
- Reference-to-performance alignment (Phase 3) is expressed as an offset on
  session time plus latency compensation (`ReferenceSyncState`).

## 3. Capture pipeline

```
getUserMedia({echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:1})
  → MediaStreamAudioSourceNode ─┬→ AnalyserNode (fft 2048) → waveform/spectrum canvases
                                └→ AudioWorkletNode "zema-frame-processor" (block 2048)
                                     → gain 0 → destination   (keeps the node pulled; inaudible)
worklet → port: {frameIndex, sampleRate, samples(transferred), rms, peak, clippedSamples}
```

`MicrophoneSession` state machine:
`idle → requesting → running ⇄ suspended | interrupted → ended | released | error`.

- `ended`: track ended (unplugged, permission revoked) — resources torn down.
- `interrupted`: Safari's `AudioContextState` when another app takes audio.
- `release()` is idempotent: stops tracks, disconnects nodes, posts `stop` to
  the worklet, closes the context. A released session cannot restart.
- The React hook releases on unmount and `pagehide` (verified by E2E: live
  tracks drop to zero after navigating away).

## 4. Capability detection

`detectAudioCapabilities()` reports secure context, mediaDevices,
getUserMedia, enumerateDevices, AudioContext, AudioWorklet, MediaRecorder MIME
support, output-device selection, microphone permission state and platform
(mobile / iOS incl. iPadOS-as-Mac / Safari). Blocking issues disable analysis;
warnings (iOS gesture requirement, mobile background suspension, no recorder)
are shown in the UI. Errors are normalised by `toAudioEngineError()` into
`unsupported | insecure-context | permission-denied | device-not-found |
device-busy | interrupted | aborted | unknown`, each with localised guidance.

## 5. Algorithms (Phase 1)

| Key@version | Where | Description |
| --- | --- | --- |
| `zema.yin@1.0.0` | TS | YIN with CMND, absolute threshold 0.12, parabolic interpolation, 60–1400 Hz, RMS gate 0.003, voiced if confidence ≥ 0.8 |
| `zema.pyin@1.0.0` | Python | librosa pYIN, frame 2048, hop 256, 60–1200 Hz |
| `zema.pitch-accuracy@0.1.0` | TS | % voiced reference frames within ±50 cents (octave-invariant by default); mistakes = same-direction runs ≥ 0.25 s |
| `zema.onset-timing@0.1.0` | TS | Greedy matching within ±60 ms; early/late/missed/extra |
| `zema.vocal-range@0.1.0` | TS | 5th–95th percentile range of confident frames; requires ≥60 frames, ≥3 s voiced, ≥7 semitones; candidates only |

Other utilities: block level (RMS/peak/dBFS, clip count at |x| ≥ 0.999),
meter ballistics, Hann-windowed radix-2 FFT, linear resampler (analysis only —
not band-limited), downmix.

## 6. Microphone quality check

Phase A: 3 s silence; Phase B: 4 s sustained voice; first 0.3 s of each phase
discarded; durations measured on the audio clock.

| Metric | Definition | Threshold |
| --- | --- | --- |
| Noise floor | median block RMS dBFS in phase A | > −50 → `noisy` |
| Voice level | 90th percentile block RMS dBFS in phase B | < −85 `no-signal`; < −42 `too-quiet`; > −6 `too-loud` |
| SNR | voice − noise | < 20 dB → `low-snr` |
| Clipping | share of phase-B blocks with clipped samples | > 1 % → `clipping` |

Verdict: `poor` if no-signal/clipping/low-snr, `acceptable` with other issues,
else `good`. Thresholds are initial values to calibrate with real devices in Phase 2.

## 7. Latency

Phase 1 reports browser values (`baseLatency + outputLatency + track latency`)
and flags output latency > 100 ms (likely Bluetooth). Phase 2 implements
`LatencyCalibrator` (click train through speakers → microphone onset detection,
median round trip and jitter) and stores per-device results.

## 8. Interfaces for later phases

`FrameAnalyzer<T>` (`PitchTracker`, `OnsetDetector`, `BeatTracker`),
`ReferenceSynchronizer`, `PerformanceScorer<T>`, `InstrumentEvaluator<T>`,
`ProcessingJob` types — see `src/analysis/interfaces.ts`. Every implementation
exposes an `AlgorithmRef` persisted with its outputs.

## 9. Recording & export

`SessionRecorder` uses MediaRecorder (`audio/webm;codecs=opus` → `audio/mp4` →
`audio/ogg`). Takes stay in memory; upload is a separate, explicit action
(Phase 3 imports). Phase 1 exposes a 5-second local test recording.

## 10. Server processing jobs

Job state lives in `processing_jobs`; Redis Streams carries ids. Handlers are
idempotent and return JSON. `audio.selftest` runs pYIN on a synthetic tone and
is labelled `synthetic: true`. Phase 3 adds `audio.analyze_reference` (decode
with FFmpeg → pYIN → immutable `reference_pitch_contours` artifact in object
storage) and `audio.analyze_take`.

---

## Phase 2 additions

### 11. Real-time pipeline (replaces the Phase-1 main-thread YIN readout)

```
AudioWorklet ring buffer (frame 2048, hop 512, sample-clock frameIndex)
   └─ MessageChannel ─▶ pitch Web Worker: PitchTracker
        decimate to ~16 kHz (Blackman windowed-sinc FIR, integer factor)
        → MPM (default) or YIN → confidence
        → adaptive noise gate (floor = 10th percentile of *unvoiced* frames; gate = max(−62 dBFS, floor+10 dB))
        → hysteresis voicing (on ≥ 0.86, off < 0.72)
        → octave mitigation (±1200 ± 120 cent jump shorter than 5 frames is folded back; sustained changes accepted)
        → median smoothing (3 frames).  Unvoiced frames never carry a pitch.
```

Timestamps: `frame.time = (frameIndex + N/2) / sampleRate` — the centre of the analysis window on the
AudioContext clock. Capture and playback share one AudioContext (`sharedContext.ts`, reference-counted).
Timeline time of a frame = `transport.referenceTime(frame.time − latency)`; latency = calibrated →
browser-reported → 80 ms assumed (the source is stored with every session).

**YIN vs MPM** (benchmark `docs/benchmarks/pitch-benchmark.md`): both < 0.3 cents on steady tones; MPM is
more accurate on vibrato/sweeps (12.5 vs 19 cents) and robust at 10 dB SNR (YIN had 13 % octave errors);
MPM costs ≈ 0.29 ms/frame vs 0.21 ms. MPM is the default. **Neural estimators (CREPE-class)** are not
bundled: DSP already meets the <15 cent target on clean signals, and models add licence, size and hardware
costs; the `PitchTracker` interface leaves room for an optional provider.

### 12. Onset, latency, leakage, adaptation

- `detectOnsets`: Hann-windowed spectral flux on log magnitudes + RMS-rise term, adaptive median threshold,
  minimum inter-onset interval (synthetic hits within 15 ms in tests).
- `analyseCalibration`: 8-click train scheduled on the context clock, matched to the first onset within
  0.5 s; returns median round trip and jitter; returns `null` when clicks are not heard (headphones).
- `detectLeakage`: compares the captured contour with the contour *actually played* (transposed, latency
  aligned); > 85 % of voiced frames within ±35 cents of the playback is flagged. Contaminated frames are
  excluded and the score is `insufficient-evidence (reference-leakage)`.
- `timeStretch` (WSOLA, 40 ms frames, ±12 ms search) and `pitchShift` run in a render Worker. The
  transformation `hz × 2^(s/12)`, time ÷ speed (`transformMelody`) is the single definition used for
  audio, visual targets and scoring.

### 13. Reference melody (`zema.reference-melody/1`)

Continuous contour: `hop` (s), `hz[]` (null = unvoiced), `confidence[]`, regions (`phrase | ornament |
flexible-timing | silence`, optional per-region tolerance), timed multilingual lyrics, provenance. Edits are
an ordered operation list over the base contour (never mutated). Alternate valid versions are stored as
labelled versions. Nothing is quantised to equal temperament.

### 14. Vocal scoring `zema.vocal-score@1.0.0`

Per phrase: pitch error = logarithmic distance in cents after open-begin constrained DTW (Sakoe–Chiba band
0.15–0.35 s by profile), octave-invariant by default, absolute or relative; timing = phrase onset offset
measured directly (not from the DTW path); start-note error (first 250 ms); melodic direction; interval
error between stable reference segments; stability; completion. Excluded: frames below confidence 0.7 or
contaminated. `insufficient-evidence` when coverage < profile minimum (0.5/0.55/0.65), < 1 s of voicing,
> 30 % contamination, or (lyrics mode) > 70 % hum-like frames. Overall = weighted mean (pitch 0.40, timing
0.15, completion 0.15, start 0.10, direction 0.10, stability 0.10) of measured dimensions only. The
configuration hash covers algorithm, profile, mode, pitch reference, octave handling and context (reference
version, transposition, speed, phrase) — progress comparisons require equal hashes.
Not claimed: pronunciation or lyric accuracy, vocal health, breathing or resonance.

### 15. Offline reference pipeline (`zema_audio.pipeline` v1.0.0)

Analysis format: mono float32, 16 kHz, hop 160 samples (10 ms). Decode via PyAV with duration and
decoded-sample limits; content hash from the stored original (integrity check before analysis); playback
derivative MP3 44.1 kHz stereo. Stages and progress: validate (2) → decode (8) → derivative (18) →
quality (30) → pYIN (40) → texture (65) → phrases (72) → rhythm (80) → waveform (85) → artifacts (92).
Quality report: RMS/peak, clipped ratio, noise floor, SNR, silence ratio, issues. Texture classifier:
chroma activity + frame-to-frame jumps + pYIN confidence → `likely-monophonic | likely-polyphonic |
difficult`; `reliable_for_scoring` additionally requires voiced ratio ≥ 0.2, ≥ 1 phrase and no clipping.
Unreliable extractions stay playable and are labelled; none are marked verified (`automatic-unverified`).
Artifacts are keyed by (owner, content hash, config hash) and cached; re-analysis supersedes, never edits.

## Phase 3 additions (instrument audio)

### 16. Raw block stream
`useLiveTracker.subscribeBlocks` forwards the worklet's contiguous 2048-sample frames (sample-clock stamped) to
instrument analysis. Analysis is offline per run (percussion/strings) or windowed (tuner: 6144 samples, estimate
every 250 ms). Capture constraints are unchanged (no echo cancellation, noise suppression or AGC).

### 17. Percussion onsets `zema.percussion-onset@1.0.0`
Adaptive noise-floor estimate → onset detection → per-strike features (strength, spectral centroid, decay).
Strike classes come only from a learner calibration; the classifier is usable only with ≥2 classes, ≥4 samples each
and separation ≥3, otherwise results are timing-only. Shake bursts (`groupShakeBursts`) merge internal rattle onsets
into one event. Known limitation: delayed speaker copies create extra events.

### 18. String pitch `zema.string-pitch@1.0.0`
`estimateHarmonicPitch` evaluates three sub-windows, requires agreement, flags octave ambiguity and returns null
rather than a guess. `detectPlucks` segments plucks. The estimator is monophonic and refuses chords.

### 19. Event scoring `zema.event-match@1.0.0`
One-to-one monotone matching inside a profile window (150/100/60 ms), overall = 60 % F1 + 40 % timing;
insufficient evidence when nothing/too much is detected or recall is low. Latency compensation follows §7.

### 20. Synthetic sounds
Karplus–Strong pluck, drum and shake voices are labelled synthetic in the UI and used for demonstration, tuning
reference tones and tests. They are not recordings of real instruments.

Benchmarks: `docs/benchmarks/instrument-benchmark.md` (synthetic). Physical validation: `docs/INSTRUMENT_VALIDATION.md`.

