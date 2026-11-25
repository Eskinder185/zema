/**
 * Linear-interpolation sample-rate conversion.
 *
 * Adequate for analysis paths whose content is well below the target Nyquist
 * (e.g. 48 kHz → 16 kHz for voice F0). It does NOT band-limit before
 * downsampling, so it must not be used for playback-quality conversion.
 * Phase 2 may replace it with a windowed-sinc resampler behind this signature.
 */
export function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate <= 0 || toRate <= 0) throw new RangeError('Sample rates must be positive');
  if (fromRate === toRate) return input.slice();
  const outLength = Math.max(0, Math.round((input.length * toRate) / fromRate));
  const out = new Float32Array(outLength);
  const ratio = fromRate / toRate;
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = pos - i0;
    out[i] = (input[i0] ?? 0) * (1 - frac) + (input[i1] ?? 0) * frac;
  }
  return out;
}

/** Averages interleaved or multi-channel buffers down to mono. */
export function downmixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return channels[0]!.slice();
  const length = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(length);
  for (const ch of channels) for (let i = 0; i < length; i++) out[i]! += ch[i]! / channels.length;
  return out;
}
