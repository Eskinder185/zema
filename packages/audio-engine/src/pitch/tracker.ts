/**
 * Real-time pitch tracker: band-limited decimation → YIN or MPM per frame →
 * voicing with hysteresis and an adaptive noise gate → octave-error mitigation
 * → confidence-aware median smoothing. Never emits a pitch for unvoiced frames.
 */
import { Decimator } from '../dsp/decimate';
import { computeBlockLevel, toDbfs } from '../dsp/level';
import { McLeodPitchEstimator } from '../dsp/mpm';
import { YinPitchEstimator } from '../dsp/pitch-yin';
import { NoiseFloorTracker } from '../dsp/noise-floor';
import { spectralShape } from '../dsp/spectral-shape';

export type PitchAlgorithm = 'yin' | 'mpm';

export interface TrackerOptions {
  inputSampleRate: number;
  algorithm?: PitchAlgorithm;
  minFrequency?: number;
  maxFrequency?: number;
  /** Confidence required to enter / stay in the voiced state. */
  voicedOn?: number;
  voicedOff?: number;
  /** Frames must be at least this far above the tracked noise floor (dB). */
  gateAboveNoiseDb?: number;
  /** Absolute minimum level for voicing (dBFS). */
  minLevelDbfs?: number;
  /**
   * Ceiling for the learned noise floor (dBFS). Without it, one loud unpitched block at start-up teaches the floor the
   * level of the signal itself, and a steady note after it is gated out for as long as it lasts.
   */
  maxNoiseFloorDbfs?: number;
  smoothingFrames?: number;
  /** A jump of ~±1200 cents shorter than this many frames is folded back. */
  octaveConfirmFrames?: number;
}

export interface TrackedFrame {
  /** Context seconds at the centre of the analysis window. */
  time: number;
  frameIndex: number;
  rmsDbfs: number;
  peakDbfs: number;
  clipped: boolean;
  noiseFloorDbfs: number;
  /** Raw estimator output (null when unvoiced). */
  rawHz: number | null;
  /** Smoothed pitch — null whenever the frame is unvoiced. */
  hz: number | null;
  confidence: number;
  voiced: boolean;
  octaveCorrected: boolean;
  /** Spectral centroid divided by f0 (low ≈ hum-like). Null when unvoiced. */
  centroidRatio: number | null;
}

export const TRACKER_ALGORITHM = { id: 'zema.pitch-tracker', version: '1.1.0' } as const;

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

export class PitchTracker {
  private readonly opts: Required<TrackerOptions>;
  private readonly decimator: Decimator;
  private readonly estimator: YinPitchEstimator | McLeodPitchEstimator;
  private readonly noise = new NoiseFloorTracker();
  private voicedState = false;
  private history: number[] = [];
  private lastHz: number | null = null;
  private octaveCandidateFrames = 0;
  private lastVoicedTime = -Infinity;
  private pendingLevel: { db: number; time: number } | null = null;

  constructor(options: TrackerOptions) {
    this.opts = {
      algorithm: 'mpm',
      minFrequency: 60,
      maxFrequency: 1100,
      voicedOn: 0.86,
      voicedOff: 0.72,
      gateAboveNoiseDb: 10,
      minLevelDbfs: -62,
      maxNoiseFloorDbfs: -45,
      smoothingFrames: 3,
      octaveConfirmFrames: 5,
      ...options,
    };
    this.decimator = new Decimator(this.opts.inputSampleRate, 16000);
    const est = {
      sampleRate: this.decimator.outputRate,
      minFrequency: this.opts.minFrequency,
      maxFrequency: this.opts.maxFrequency,
      silenceRms: 0,
    };
    this.estimator =
      this.opts.algorithm === 'yin'
        ? new YinPitchEstimator({ ...est, voicedConfidence: 0 })
        : new McLeodPitchEstimator({ ...est, voicedClarity: 0 });
  }

  get algorithm(): PitchAlgorithm {
    return this.opts.algorithm;
  }

  reset(): void {
    this.voicedState = false;
    this.history = [];
    this.lastHz = null;
    this.octaveCandidateFrames = 0;
    this.lastVoicedTime = -Infinity;
    this.noise.reset();
  }

  process(samples: Float32Array, frameIndex: number): TrackedFrame {
    const sr = this.opts.inputSampleRate;
    const time = (frameIndex + samples.length / 2) / sr;
    const level = computeBlockLevel(samples);
    // The floor learns only from frames that turn out unvoiced (see unvoiced()),
    // so sustained singing never raises its own gate.
    const noiseFloorDbfs = this.noise.value();
    const base = {
      time,
      frameIndex,
      rmsDbfs: level.rmsDbfs,
      peakDbfs: toDbfs(level.peak),
      clipped: level.clippedSamples > 0,
      noiseFloorDbfs,
    };
    const gate = Math.max(this.opts.minLevelDbfs, Math.min(noiseFloorDbfs, this.opts.maxNoiseFloorDbfs) + this.opts.gateAboveNoiseDb);
    this.pendingLevel = { db: level.rmsDbfs, time };
    if (level.rmsDbfs < gate) return this.unvoiced(base, null, 0);

    const decimated = this.decimator.process(samples);
    const est = this.estimator.estimate(decimated);
    const threshold = this.voicedState ? this.opts.voicedOff : this.opts.voicedOn;
    if (est.frequencyHz === null || est.confidence < threshold) return this.unvoiced(base, est.frequencyHz, est.confidence);

    let hz = est.frequencyHz;
    let octaveCorrected = false;
    const recent = this.lastHz !== null && time - this.lastVoicedTime < 0.08;
    if (recent && this.lastHz !== null) {
      const d = cents(hz, this.lastHz);
      if (Math.abs(Math.abs(d) - 1200) < 120) {
        this.octaveCandidateFrames++;
        if (this.octaveCandidateFrames < this.opts.octaveConfirmFrames) {
          hz = hz * 2 ** (-Math.sign(d)); // fold back to the established octave
          octaveCorrected = true;
        } else {
          this.history = []; // a sustained octave change is real
          this.octaveCandidateFrames = 0;
        }
      } else {
        this.octaveCandidateFrames = 0;
      }
    } else {
      this.history = [];
      this.octaveCandidateFrames = 0;
    }

    this.voicedState = true;
    this.pendingLevel = null;
    this.lastVoicedTime = time;
    const c = 1200 * Math.log2(hz / 440);
    this.history.push(c);
    if (this.history.length > this.opts.smoothingFrames) this.history.shift();
    const sorted = [...this.history].sort((a, b) => a - b);
    const smoothed = 440 * 2 ** (sorted[Math.floor(sorted.length / 2)]! / 1200);
    if (!octaveCorrected) this.lastHz = hz;
    const shape = spectralShape(decimated, this.decimator.outputRate);
    return {
      ...base,
      rawHz: est.frequencyHz,
      hz: smoothed,
      confidence: est.confidence,
      voiced: true,
      octaveCorrected,
      centroidRatio: shape.centroidHz > 0 ? shape.centroidHz / smoothed : null,
    };
  }

  private unvoiced(base: Omit<TrackedFrame, 'rawHz' | 'hz' | 'confidence' | 'voiced' | 'octaveCorrected' | 'centroidRatio'>, rawHz: number | null, confidence: number): TrackedFrame {
    this.voicedState = false;
    if (this.pendingLevel) this.noise.push(this.pendingLevel.db, this.pendingLevel.time);
    this.pendingLevel = null;
    return { ...base, rawHz, hz: null, confidence, voiced: false, octaveCorrected: false, centroidRatio: null };
  }
}
