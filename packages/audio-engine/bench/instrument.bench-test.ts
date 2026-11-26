/**
 * Instrument benchmark (SYNTHETIC ONLY). Writes docs/benchmarks/instrument-benchmark.{json,md}.
 *
 * Synthetic percussion, shakes and plucked strings characterise the detectors under controlled conditions.
 * They do NOT validate performance on physical kebero, tsenatsil, begena or krar — see the physical
 * validation protocol in docs/INSTRUMENT_VALIDATION.md.
 */
import { writeFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
  PERCUSSION_ALGORITHM,
  STRING_PITCH_ALGORITHM,
  analyzeStrikes,
  detectPlucks,
  estimateHarmonicPitch,
  groupShakeBursts,
  mixSignals,
  placeEvents,
  renderDrumHit,
  renderPluck,
  renderShake,
  whiteNoise,
} from '../src';

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);
const p95 = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))]! : NaN);
const r = (x: number, d = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

interface MatchStats {
  tp: number;
  fp: number;
  fn: number;
  errorsMs: number[];
}

/** Greedy nearest matching within tolerance (benchmark-only; scoring uses the DP matcher). */
function evaluate(truth: number[], detected: number[], tolSeconds = 0.05): MatchStats {
  const used = new Set<number>();
  const errorsMs: number[] = [];
  let tp = 0;
  for (const t of truth) {
    let best = -1;
    for (let i = 0; i < detected.length; i++) {
      if (used.has(i)) continue;
      if (Math.abs(detected[i]! - t) <= tolSeconds && (best === -1 || Math.abs(detected[i]! - t) < Math.abs(detected[best]! - t))) best = i;
    }
    if (best >= 0) {
      used.add(best);
      tp++;
      errorsMs.push(Math.abs(detected[best]! - t) * 1000);
    }
  }
  return { tp, fp: detected.length - tp, fn: truth.length - tp, errorsMs };
}

function agg(list: MatchStats[]) {
  const tp = list.reduce((a, s) => a + s.tp, 0);
  const fp = list.reduce((a, s) => a + s.fp, 0);
  const fn = list.reduce((a, s) => a + s.fn, 0);
  const errs = list.flatMap((s) => s.errorsMs);
  return { events: tp + fn, precision: r(tp / Math.max(1, tp + fp), 3), recall: r(tp / Math.max(1, tp + fn), 3), medianErrorMs: r(median(errs)), p95ErrorMs: r(p95(errs)), falsePositives: fp };
}

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

test('instrument benchmark (synthetic)', () => {
  const percussion: Record<string, MatchStats[]> = {};
  const push = (k: string, s: MatchStats) => (percussion[k] ??= []).push(s);
  const timings: number[] = [];

  for (const sr of [22050, 44100, 48000]) {
    const left = renderDrumHit('left', sr);
    const right = renderDrumHit('right', sr);
    const run = (label: string, truth: number[], signal: Float32Array, opts = {}) => {
      const t0 = performance.now();
      const det = analyzeStrikes(signal, sr, opts).map((s) => s.time);
      timings.push((performance.now() - t0) / (signal.length / sr));
      push(`${label}`, evaluate(truth, det));
    };
    const dur = (truth: number[]) => truth[truth.length - 1]! + 1;
    const regular = Array.from({ length: 16 }, (_, i) => 0.5 + i * 0.5);
    run('isolated strikes (500 ms apart)', regular, placeEvents(left, regular, sr, dur(regular)));
    run('isolated strikes, alternating heads', regular, mixSignals(placeEvents(left, regular.filter((_, i) => i % 2 === 0), sr, dur(regular)), placeEvents(right, regular.filter((_, i) => i % 2), sr, dur(regular))));
    const fast = Array.from({ length: 24 }, (_, i) => 0.4 + i * 0.12);
    run('consecutive strikes (120 ms apart)', fast, placeEvents(left, fast, sr, dur(fast)));
    const faster = Array.from({ length: 24 }, (_, i) => 0.4 + i * 0.09);
    run('consecutive strikes (90 ms apart)', faster, placeEvents(left, faster, sr, dur(faster)), { minInterOnsetSeconds: 0.05 });
    const shifted = regular.map((t, i) => t + (i % 2 ? 0.045 : -0.03));
    run('timing-shifted strikes (+45/−30 ms)', shifted, placeEvents(left, shifted, sr, dur(shifted)));
    const accel = Array.from({ length: 16 }, (_, i) => 0.4 + (i * 0.6 - i * i * 0.015));
    run('tempo change (accelerating)', accel, placeEvents(left, accel, sr, dur(accel)));
    for (const [snr, amp] of [[20, 0.01], [10, 0.03], [3, 0.08]] as const) {
      run(`strikes in noise (~${snr} dB SNR)`, regular, mixSignals(placeEvents(left, regular, sr, dur(regular)), whiteNoise(Math.round(dur(regular) * sr), amp, snr)));
    }
    // Leakage: a quieter, delayed copy (room echo / speaker bleed) 180 ms after each strike.
    const bleed = mixSignals(placeEvents(left, regular, sr, dur(regular)), Float32Array.from(placeEvents(left, regular.map((t) => t + 0.18), sr, dur(regular)), (v) => v * 0.35));
    run('audio leakage (delayed 35 % copy)', regular, bleed);
    run('silence', [], new Float32Array(sr * 5));
    run('broadband noise only', [], whiteNoise(sr * 5, 0.02, 99));
  }

  const percussionSummary = Object.fromEntries(Object.entries(percussion).map(([k, v]) => [k, agg(v)]));

  // Shaker bursts
  const bursts: Record<string, { truth: number; found: number; medianErrorMs: number | null }> = {};
  for (const sr of [22050, 44100, 48000]) {
    const times = Array.from({ length: 12 }, (_, i) => 0.5 + i * 0.6);
    const signal = placeEvents(renderShake(sr), times, sr, 8.5);
    const det = groupShakeBursts(analyzeStrikes(signal, sr, { minInterOnsetSeconds: 0.015 })).map((b) => b.time);
    bursts[`${sr} Hz`] = { truth: times.length, found: det.length, medianErrorMs: r(median(evaluate(times, det, 0.06).errorsMs)) };
  }

  // Strings
  const stringRows: Array<{ hz: number; sr: number; errCents: number | null; confidence: number }> = [];
  let octaveErrors = 0;
  for (const sr of [22050, 44100, 48000]) {
    for (const f of [82.41, 110, 146.83, 196, 261.63, 349.23, 440, 587.33, 880]) {
      const pluck = renderPluck(f, sr, 1.0);
      const p = estimateHarmonicPitch(pluck.subarray(Math.floor(0.06 * sr), Math.floor(0.46 * sr)), sr);
      if (p.hz && Math.abs(Math.abs(cents(p.hz, f)) - 1200) < 100) octaveErrors++;
      stringRows.push({ hz: f, sr, errCents: p.hz ? cents(p.hz, f) : null, confidence: p.confidence });
    }
  }
  const absErr = stringRows.filter((x) => x.errCents !== null).map((x) => Math.abs(x.errCents!));
  const detuned = [-50, -25, 25, 50].map((d) => {
    const errs = [110, 196, 261.63].map((f) => {
      const sr = 44100;
      const p = estimateHarmonicPitch(renderPluck(f * 2 ** (d / 1200), sr, 1.0).subarray(3000, 20000), sr);
      return p.hz ? cents(p.hz, f) : NaN;
    });
    return { injectedCents: d, measuredMedianCents: r(median(errs.filter(Number.isFinite))) };
  });
  // Polyphonic: three simultaneous strings through the monophonic estimator.
  const sr = 44100;
  const chord = [196, 246.94, 293.66].reduce<Float32Array>((acc, f) => mixSignals(acc, renderPluck(f, sr, 1.0)), new Float32Array(sr));
  const poly = estimateHarmonicPitch(chord.subarray(3000, 23000), sr);
  const monoOnChord = { hz: poly.hz === null ? null : r(poly.hz), confidence: r(poly.confidence, 2), note: 'A monophonic estimator must not be used to recognise chords; strum evaluation is timing-only.' };
  const noiseNull = estimateHarmonicPitch(whiteNoise(sr, 0.2, 5), sr).hz === null;
  const silenceNull = estimateHarmonicPitch(new Float32Array(sr), sr).hz === null;
  const pluckTimes = [0.4, 1.4, 2.4, 3.4];
  const seq = [196, 220, 246.94, 261.63].reduce<Float32Array>((acc, f, i) => mixSignals(acc, placeEvents(renderPluck(f, sr, 1.0), [pluckTimes[i]!], sr, 4.6)), new Float32Array(Math.floor(4.6 * sr)));
  const plucks = detectPlucks(seq, sr);

  const report = {
    generatedAt: new Date().toISOString(),
    algorithms: { percussion: PERCUSSION_ALGORITHM, stringPitch: STRING_PITCH_ALGORITHM },
    conditions: {
      runtime: `Node ${process.version}`,
      os: `${platform()} ${release()}`,
      cpu: cpus()[0]?.model ?? 'unknown',
      sampleRates: [22050, 44100, 48000],
      matchTolerance: '±50 ms (precision/recall); onset error is measured on matched events only',
      note: 'Synthetic signals. Not a validation of physical instruments.',
    },
    percussion: percussionSummary,
    shakeBursts: bursts,
    strings: {
      plucks: stringRows.length,
      medianAbsErrorCents: r(median(absErr)),
      p95AbsErrorCents: r(p95(absErr)),
      nullEstimates: stringRows.filter((x) => x.errCents === null).length,
      octaveErrors,
      detuned,
      monophonicEstimatorOnChord: monoOnChord,
      noiseGivesNoPitch: noiseNull,
      silenceGivesNoPitch: silenceNull,
      pluckSequence: { truth: 4, detected: plucks.length, withPitch: plucks.filter((p) => p.pitch.hz).length },
    },
    processing: { realtimeFactorMedian: r(1000 / median(timings), 0), msPerSecondOfAudioMedian: r(median(timings), 2), p95MsPerSecond: r(p95(timings), 2) },
  };
  const root = resolve(import.meta.dirname, '../../../docs/benchmarks');
  writeFileSync(resolve(root, 'instrument-benchmark.json'), JSON.stringify(report, null, 2) + '\n');
  const rows = Object.entries(percussionSummary).map(([k, v]) => `| ${k} | ${v.events} | ${v.precision} | ${v.recall} | ${v.medianErrorMs ?? '—'} | ${v.p95ErrorMs ?? '—'} | ${v.falsePositives} |`);
  writeFileSync(
    resolve(root, 'instrument-benchmark.md'),
    `# Instrument benchmark (synthetic)\n\nGenerated ${report.generatedAt} by \`pnpm bench:audio\` · ${PERCUSSION_ALGORITHM.id}@${PERCUSSION_ALGORITHM.version}, ${STRING_PITCH_ALGORITHM.id}@${STRING_PITCH_ALGORITHM.version}\n\n` +
      `Conditions: ${report.conditions.runtime}; ${report.conditions.os}; ${report.conditions.cpu}; sample rates 22.05/44.1/48 kHz.\n\n> ${report.conditions.note} Real-instrument validation is still required (docs/INSTRUMENT_VALIDATION.md).\n\n` +
      `## Percussion onsets (aggregated over sample rates)\n\n| Condition | Events | Precision | Recall | Median onset error (ms) | P95 (ms) | False positives |\n|---|---|---|---|---|---|---|\n${rows.join('\n')}\n\n` +
      `## Shake bursts\n\n| Rate | Shakes | Found | Median error (ms) |\n|---|---|---|---|\n${Object.entries(bursts).map(([k, v]) => `| ${k} | ${v.truth} | ${v.found} | ${v.medianErrorMs} |`).join('\n')}\n\n` +
      `## Plucked-string pitch\n\n- ${stringRows.length} synthetic plucks (82–880 Hz × 3 sample rates): median |error| ${report.strings.medianAbsErrorCents} cents, p95 ${report.strings.p95AbsErrorCents} cents, ${report.strings.nullEstimates} refused (no confident pitch), ${octaveErrors} octave errors.\n` +
      `- Detuned strings (injected → measured median): ${detuned.map((d) => `${d.injectedCents} → ${d.measuredMedianCents}`).join('; ')} cents.\n` +
      `- Monophonic estimator on a three-string chord: ${JSON.stringify(monoOnChord)}\n- Noise → no pitch: ${noiseNull}; silence → no pitch: ${silenceNull}.\n- Four-pluck sequence: ${plucks.length} detected, ${plucks.filter((p) => p.pitch.hz).length} with a confident pitch.\n\n` +
      `## Processing\n\nMedian ${report.processing.msPerSecondOfAudioMedian} ms per second of audio (×${report.processing.realtimeFactorMedian} real time), p95 ${report.processing.p95MsPerSecond} ms/s.\n`,
  );

  // Engineering gates (Phase 3): clean synthetic percussion median onset error < 35 ms; silence/noise produce no events.
  expect(percussionSummary['isolated strikes (500 ms apart)']!.medianErrorMs!).toBeLessThan(35);
  expect(percussionSummary['consecutive strikes (120 ms apart)']!.medianErrorMs!).toBeLessThan(35);
  expect(percussionSummary['silence']!.falsePositives).toBe(0);
  expect(percussionSummary['broadband noise only']!.falsePositives).toBe(0);
  expect(report.strings.medianAbsErrorCents!).toBeLessThan(15);
  expect(noiseNull && silenceNull).toBe(true);
});
