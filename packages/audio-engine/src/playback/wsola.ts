/**
 * Offline time-scale modification (WSOLA — waveform-similarity overlap-add)
 * and pitch shifting (time-stretch + band-limited-enough resampling).
 *
 * - `timeStretch(x, rate)`: rate > 1 = faster (shorter), pitch preserved.
 * - `pitchShift(x, semitones)`: duration preserved, pitch × 2^(s/12).
 *
 * Original implementation (no third-party code). Quality is adequate for
 * practice material (speech/voice, moderate factors 0.5–1.5, ±6 semitones);
 * artefacts grow with larger factors. Browsers also offer native speed change
 * with pitch preservation via HTMLMediaElement.preservesPitch.
 */
import { hannWindow } from '../dsp/fft';
import { resampleLinear } from '../dsp/resample';

export const WSOLA_ALGORITHM = { id: 'zema.wsola', version: '1.0.0' } as const;

export function timeStretch(input: Float32Array, rate: number, sampleRate = 44100): Float32Array {
  if (!(rate > 0)) throw new RangeError('rate must be positive');
  if (Math.abs(rate - 1) < 1e-6) return input.slice();
  const frame = Math.round(sampleRate * 0.04) & ~1; // 40 ms
  const hopOut = frame / 2;
  const hopIn = hopOut * rate;
  const tolerance = Math.round(sampleRate * 0.012); // ±12 ms search
  const window = hannWindow(frame);
  const outLength = Math.ceil(input.length / rate) + frame;
  const out = new Float32Array(outLength);
  const norm = new Float32Array(outLength);

  let prevCopyStart = 0;
  let outPos = 0;
  for (let k = 0; outPos + frame < outLength; k++) {
    const nominal = Math.round(k * hopIn);
    if (nominal + frame + tolerance >= input.length) break;
    let best = nominal;
    if (k > 0) {
      // Find the segment around `nominal` most similar to the natural continuation of the previous one.
      const target = prevCopyStart + hopOut;
      let bestScore = -Infinity;
      for (let d = -tolerance; d <= tolerance; d += 2) {
        const cand = nominal + d;
        if (cand < 0 || cand + frame >= input.length) continue;
        let score = 0;
        for (let i = 0; i < hopOut; i += 4) score += input[cand + i]! * input[target + i]!;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
    }
    for (let i = 0; i < frame; i++) {
      out[outPos + i]! += input[best + i]! * window[i]!;
      norm[outPos + i]! += window[i]!;
    }
    prevCopyStart = best;
    outPos += hopOut;
  }
  const length = Math.min(outLength, Math.round(input.length / rate));
  const result = new Float32Array(length);
  for (let i = 0; i < length; i++) result[i] = norm[i]! > 1e-3 ? out[i]! / norm[i]! : 0;
  return result;
}

export function pitchShift(input: Float32Array, semitones: number, sampleRate = 44100): Float32Array {
  if (Math.abs(semitones) < 1e-6) return input.slice();
  const factor = 2 ** (semitones / 12);
  // Stretch to `factor` × duration, then resample back to the original length.
  const stretched = timeStretch(input, 1 / factor, sampleRate);
  const resampled = resampleLinear(stretched, sampleRate * factor, sampleRate);
  if (resampled.length === input.length) return resampled;
  const out = new Float32Array(input.length);
  out.set(resampled.subarray(0, Math.min(resampled.length, input.length)));
  return out;
}

/** Combined transformation used for practice versions (consistent with target transforms). */
export function renderPracticeVersion(input: Float32Array, sampleRate: number, semitones: number, speed: number): Float32Array {
  const shifted = pitchShift(input, semitones, sampleRate);
  return timeStretch(shifted, speed, sampleRate);
}
