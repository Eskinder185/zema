import { describe, expect, it } from 'vitest';
import {
  AudioTimebase,
  YinPitchEstimator,
  assessMicrophoneQuality,
  binFrequency,
  computeBlockLevel,
  harmonicTone,
  magnitudeSpectrum,
  meterBallistics,
  resampleLinear,
  sine,
  toDbfs,
  whiteNoise,
  DBFS_FLOOR,
} from '../src';

describe('level metering', () => {
  it('computes RMS and peak of a full-scale sine', () => {
    const level = computeBlockLevel(sine(1000, 48000, 4800, 1));
    expect(level.rms).toBeCloseTo(Math.SQRT1_2, 3);
    expect(level.peak).toBeGreaterThan(0.999);
    expect(level.rmsDbfs).toBeCloseTo(-3.01, 1);
  });

  it('reports the dBFS floor for digital silence', () => {
    expect(toDbfs(0)).toBe(DBFS_FLOOR);
    expect(computeBlockLevel(new Float32Array(512)).rmsDbfs).toBe(DBFS_FLOOR);
  });

  it('counts clipped samples', () => {
    const block = new Float32Array([0, 1, -1, 0.5, 0.9995]);
    expect(computeBlockLevel(block).clippedSamples).toBe(3);
  });

  it('applies instant attack and linear release ballistics', () => {
    expect(meterBallistics(-40, -10, 0.1)).toBe(-10);
    expect(meterBallistics(-10, -60, 0.5, 24)).toBeCloseTo(-22);
    expect(meterBallistics(-10, -12, 1, 24)).toBe(-12);
  });
});

describe('YIN pitch estimation', () => {
  const sr = 48000;
  const yin = new YinPitchEstimator({ sampleRate: sr });

  it.each([82.41, 110, 196, 261.63, 440, 880])('detects a %s Hz sine within 0.5%%', (f) => {
    const result = yin.estimate(sine(f, sr, 2048));
    expect(result.voiced).toBe(true);
    expect(result.frequencyHz).not.toBeNull();
    expect(Math.abs(result.frequencyHz! - f) / f).toBeLessThan(0.005);
    expect(result.confidence).toBeGreaterThan(0.9);
  });

  it('detects the fundamental of a harmonic-rich tone (no octave error)', () => {
    const result = yin.estimate(harmonicTone(146.83, sr, 2048));
    expect(result.voiced).toBe(true);
    expect(result.frequencyHz!).toBeCloseTo(146.83, 0);
  });

  it('reports silence as unvoiced', () => {
    expect(yin.estimate(new Float32Array(2048))).toEqual({ frequencyHz: null, confidence: 0, voiced: false });
  });

  it('does not report white noise as voiced', () => {
    const result = yin.estimate(whiteNoise(2048, 0.3, 7));
    expect(result.voiced).toBe(false);
  });

  it('exposes the minimum block size for its lowest frequency', () => {
    expect(yin.minimumBlockSize).toBe(1600);
  });
});

describe('resampling', () => {
  it('preserves duration and pitch when downsampling 48k → 16k', () => {
    const input = sine(220, 48000, 48000);
    const out = resampleLinear(input, 48000, 16000);
    expect(out.length).toBe(16000);
    const yin = new YinPitchEstimator({ sampleRate: 16000 });
    expect(yin.estimate(out.subarray(0, 2048)).frequencyHz!).toBeCloseTo(220, 0);
  });

  it('returns a copy when rates are equal', () => {
    const input = new Float32Array([1, 2, 3]);
    const out = resampleLinear(input, 44100, 44100);
    expect(Array.from(out)).toEqual([1, 2, 3]);
    expect(out).not.toBe(input);
  });
});

describe('FFT magnitude spectrum', () => {
  it('peaks at the bin of a bin-centred sine with ≈ unit magnitude', () => {
    const n = 1024;
    const sr = 48000;
    const bin = 64;
    const spectrum = magnitudeSpectrum(sine(binFrequency(bin, n, sr), sr, n, 1));
    let maxBin = 0;
    for (let k = 1; k < spectrum.length; k++) if (spectrum[k]! > spectrum[maxBin]!) maxBin = k;
    expect(maxBin).toBe(bin);
    expect(spectrum[bin]!).toBeGreaterThan(0.95);
    expect(spectrum[bin]!).toBeLessThan(1.05);
  });

  it('rejects non power-of-two sizes', () => {
    expect(() => magnitudeSpectrum(new Float32Array(1000))).toThrow(RangeError);
  });
});

describe('timebase', () => {
  it('converts frames to context and session seconds', () => {
    const tb = new AudioTimebase(48000, 96000);
    expect(tb.frameToContextSeconds(144000)).toBe(3);
    expect(tb.frameToSessionSeconds(144000)).toBe(1);
    expect(tb.sessionSecondsToFrame(1)).toBe(144000);
    expect(tb.contextToSessionSeconds(3)).toBe(1);
    expect(tb.blockCentreSessionSeconds(96000, 2048)).toBeCloseTo(1024 / 48000);
  });

  it('rejects invalid sample rates', () => {
    expect(() => new AudioTimebase(0)).toThrow(RangeError);
  });
});

describe('microphone quality assessment', () => {
  const block = (rmsDbfs: number, clippedSamples = 0) => ({
    rms: 10 ** (rmsDbfs / 20),
    peak: 10 ** (rmsDbfs / 20) * 1.4,
    rmsDbfs,
    peakDbfs: rmsDbfs + 3,
    clippedSamples,
  });
  const many = (db: number, n = 40) => Array.from({ length: n }, () => block(db));

  it('rates a quiet room and healthy voice level as good', () => {
    const r = assessMicrophoneQuality(many(-65), many(-20));
    expect(r.verdict).toBe('good');
    expect(r.snrDb).toBeCloseTo(45);
  });

  it('flags a disconnected / silent input', () => {
    const r = assessMicrophoneQuality(many(-110), many(-108));
    expect(r.issues).toContain('no-signal');
    expect(r.verdict).toBe('poor');
  });

  it('flags clipping', () => {
    const voice = [...many(-5, 30), ...Array.from({ length: 10 }, () => block(-2, 12))];
    const r = assessMicrophoneQuality(many(-60), voice);
    expect(r.issues).toEqual(expect.arrayContaining(['too-loud', 'clipping']));
    expect(r.verdict).toBe('poor');
  });

  it('flags a noisy room with poor SNR', () => {
    const r = assessMicrophoneQuality(many(-40), many(-30));
    expect(r.issues).toEqual(expect.arrayContaining(['noisy', 'low-snr']));
  });

  it('requires both phases', () => {
    expect(() => assessMicrophoneQuality([], many(-20))).toThrow(RangeError);
  });
});
