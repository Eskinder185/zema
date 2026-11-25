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
