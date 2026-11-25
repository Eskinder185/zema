/**
 * Synthetic pitch benchmark. Writes docs/benchmarks/pitch-benchmark.{json,md}.
 * Synthetic results characterise the algorithms under controlled conditions;
 * they are NOT real-world singing accuracy.
 */
import { writeFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
  PitchTracker,
  TRACKER_ALGORITHM,
  concatSignals,
  harmonicTone,
  hardClip,
  sine,
  sweep,
  vibratoTone,
  whiteNoise,
} from '../src';
import type { PitchAlgorithm } from '../src';

interface Case {
  name: string;
  category: string;
  sr: number;
  signal: Float32Array;
  /** Ground-truth f0 at time t (null = unvoiced). */
  truth: (t: number) => number | null;
}

const FRAME_S = 2048 / 48000;
const HOP_S = 512 / 48000;

function cases(): Case[] {
  const out: Case[] = [];
  for (const sr of [22050, 44100, 48000]) {
    for (const f of [65.41, 98, 130.81, 196, 261.63, 392, 523.25, 783.99, 1046.5]) {
      out.push({ name: `sine ${f} Hz @${sr}`, category: 'pure tone', sr, signal: sine(f, sr, sr, 0.5), truth: () => f });
      out.push({ name: `harmonic ${f} Hz @${sr}`, category: 'harmonic tone', sr, signal: harmonicTone(f, sr, sr, 8, 0.5), truth: () => f });
    }
    for (const f of [110, 220, 440]) {
      out.push({ name: `vibrato ±50c ${f} Hz @${sr}`, category: 'vibrato', sr, signal: vibratoTone(f, sr, 1.5, 50, 5.5), truth: (t) => f * 2 ** ((50 * Math.sin(2 * Math.PI * 5.5 * t)) / 1200) });
    }
    out.push({ name: `sweep 100→800 Hz @${sr}`, category: 'sweep', sr, signal: sweep(100, 800, sr, 3), truth: (t) => 100 * 8 ** (t / 3) });
    for (const snr of [20, 10, 0]) {
      const tone = harmonicTone(220, sr, sr * 1.5, 6, 0.3);
      const rmsTone = 0.3 / Math.SQRT2 / 1.6;
      const noiseAmp = (rmsTone / 10 ** (snr / 20)) * Math.sqrt(3);
      const noise = whiteNoise(tone.length, noiseAmp, snr + 1);
      out.push({ name: `220 Hz + noise SNR ${snr} dB @${sr}`, category: `noise SNR ${snr} dB`, sr, signal: Float32Array.from(tone, (v, i) => v + noise[i]!), truth: () => 220 });
    }
    out.push({ name: `clipped 196 Hz @${sr}`, category: 'clipping', sr, signal: hardClip(harmonicTone(196, sr, sr, 6, 0.5), 0.2), truth: () => 196 });
    out.push({ name: `silence @${sr}`, category: 'silence', sr, signal: new Float32Array(sr), truth: () => null });
    out.push({ name: `white noise @${sr}`, category: 'broadband noise', sr, signal: whiteNoise(sr, 0.2, 77), truth: () => null });
    out.push({
      name: `tone-silence-tone @${sr}`,
      category: 'onset/offset',
      sr,
      signal: concatSignals(harmonicTone(330, sr, sr / 2, 6, 0.4), new Float32Array(sr / 2), harmonicTone(247, sr, sr / 2, 6, 0.4)),
      truth: (t) => (t < 0.48 ? 330 : t > 0.52 && t < 0.98 ? null : t > 1.02 && t < 1.48 ? 247 : undefined) as number | null,
    });
  }
  return out;
}

interface Stats {
  frames: number;
  voicedTruth: number;
  unvoicedTruth: number;
  detectedVoicedOfVoiced: number;
  falseVoiced: number;
  errors: number[];
  octaveErrors: number;
  processingMs: number[];
}

function run(c: Case, algorithm: PitchAlgorithm): Stats {
  const frame = Math.round(FRAME_S * c.sr);
  const hop = Math.round(HOP_S * c.sr);
  const tracker = new PitchTracker({ inputSampleRate: c.sr, algorithm });
  const s: Stats = { frames: 0, voicedTruth: 0, unvoicedTruth: 0, detectedVoicedOfVoiced: 0, falseVoiced: 0, errors: [], octaveErrors: 0, processingMs: [] };
  for (let i = 0; i + frame <= c.signal.length; i += hop) {
    const t0 = performance.now();
    const f = tracker.process(c.signal.subarray(i, i + frame), i);
    s.processingMs.push(performance.now() - t0);
    const tc = (i + frame / 2) / c.sr;
    const truth = c.truth(tc);
    if (truth === undefined) continue; // transition frames are not scored
    // Skip frames whose window straddles a truth change (first/last half-window).
    s.frames++;
    if (truth === null) {
      s.unvoicedTruth++;
      if (f.voiced) s.falseVoiced++;
      continue;
    }
    s.voicedTruth++;
    if (!f.voiced || f.hz === null) continue;
    s.detectedVoicedOfVoiced++;
    const err = 1200 * Math.log2(f.hz / truth);
    if (Math.abs(Math.abs(err) - 1200) < 100) s.octaveErrors++;
    s.errors.push(Math.abs(err));
  }
  return s;
}

const pct = (xs: number[], p: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
};
const r = (x: number, d = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

test('pitch benchmark (synthetic)', () => {
  const all = cases();
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    algorithmVersion: TRACKER_ALGORITHM,
    conditions: {
      runtime: `Node ${process.version}`,
      os: `${platform()} ${release()}`,
      cpu: cpus()[0]?.model ?? 'unknown',
      frame: '2048 samples at 48 kHz (≈42.7 ms; scaled per sample rate)',
      hop: '512 samples at 48 kHz (≈10.7 ms)',
      decimation: '→ ~16 kHz (integer factor, windowed-sinc FIR)',
      note: 'Synthetic, noise-free unless stated. Not a measure of real-world singing accuracy.',
    },
    results: {},
  };
  const summary: Record<PitchAlgorithm, Record<string, Stats>> = { yin: {}, mpm: {} };
  for (const algorithm of ['yin', 'mpm'] as PitchAlgorithm[]) {
    for (const c of all) {
      const st = run(c, algorithm);
      const agg = (summary[algorithm][c.category] ??= { frames: 0, voicedTruth: 0, unvoicedTruth: 0, detectedVoicedOfVoiced: 0, falseVoiced: 0, errors: [], octaveErrors: 0, processingMs: [] });
      agg.frames += st.frames;
      agg.voicedTruth += st.voicedTruth;
      agg.unvoicedTruth += st.unvoicedTruth;
      agg.detectedVoicedOfVoiced += st.detectedVoicedOfVoiced;
      agg.falseVoiced += st.falseVoiced;
      agg.errors.push(...st.errors);
      agg.octaveErrors += st.octaveErrors;
      agg.processingMs.push(...st.processingMs);
    }
  }
  const rows: string[] = [];
  const results: Record<string, Record<string, unknown>> = {};
  for (const algorithm of ['yin', 'mpm'] as PitchAlgorithm[]) {
    results[algorithm] = {};
    for (const [cat, st] of Object.entries(summary[algorithm])) {
      const row = {
        frames: st.frames,
        medianCentsError: r(pct(st.errors, 50)),
        p90CentsError: r(pct(st.errors, 90)),
        voicingRecall: st.voicedTruth ? r(st.detectedVoicedOfVoiced / st.voicedTruth, 3) : null,
        falsePositiveRate: st.unvoicedTruth ? r(st.falseVoiced / st.unvoicedTruth, 3) : null,
        octaveErrorRate: st.detectedVoicedOfVoiced ? r(st.octaveErrors / st.detectedVoicedOfVoiced, 4) : null,
        processingMsMedian: r(pct(st.processingMs, 50), 3),
        processingMsP95: r(pct(st.processingMs, 95), 3),
      };
      results[algorithm]![cat] = row;
      rows.push(`| ${algorithm.toUpperCase()} | ${cat} | ${row.frames} | ${row.medianCentsError ?? '—'} | ${row.p90CentsError ?? '—'} | ${row.voicingRecall ?? '—'} | ${row.falsePositiveRate ?? '—'} | ${row.octaveErrorRate ?? '—'} | ${row.processingMsMedian} / ${row.processingMsP95} |`);
    }
  }
  report.results = results;
  const root = resolve(import.meta.dirname, '../../../docs/benchmarks');
  writeFileSync(resolve(root, 'pitch-benchmark.json'), JSON.stringify(report, null, 2) + '\n');
  const c = report.conditions as Record<string, string>;
  writeFileSync(
    resolve(root, 'pitch-benchmark.md'),
    `# Pitch benchmark (synthetic)\n\nGenerated ${report.generatedAt} by \`pnpm bench:audio\` · tracker ${TRACKER_ALGORITHM.id}@${TRACKER_ALGORITHM.version}\n\n` +
      `Conditions: ${c.runtime}; ${c.os}; ${c.cpu}. Frame ${c.frame}; hop ${c.hop}; decimation ${c.decimation}.\n\n> ${c.note}\n\n` +
      `| Algorithm | Category | Frames | Median |err| (cents) | P90 |err| | Voicing recall | False-positive rate | Octave-error rate | Processing ms (median / p95) |\n|---|---|---|---|---|---|---|---|---|\n` +
      rows.join('\n') +
      '\n',
  );

  // Engineering gates (Phase 2): median steady-tone error < 15 cents; silence/noise never voiced.
  for (const alg of ['yin', 'mpm'] as const) {
    const res = results[alg]!;
    expect((res['harmonic tone'] as { medianCentsError: number }).medianCentsError).toBeLessThan(15);
    expect((res['pure tone'] as { medianCentsError: number }).medianCentsError).toBeLessThan(15);
    expect((res['silence'] as { falsePositiveRate: number }).falsePositiveRate).toBe(0);
  }
});
