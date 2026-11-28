import { mkdirSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { resolve } from 'node:path';
import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

/**
 * System benchmark: resource hygiene and main-thread responsiveness of the real microphone pipeline (Chrome's fake capture
 * device → getUserMedia → AudioWorklet → pitch worker → UI). It asserts that nothing leaks (media tracks, AudioContexts,
 * workers, object URLs) across repeated start/stop cycles and that a long session stays responsive and bounded in memory,
 * then writes the measurements to docs/benchmarks/system-benchmark.{json,md}. Synthetic input only — see
 * docs/AUDIO_BENCHMARK_REPORT.md for what that does and does not show.
 */
test.use({ launchOptions: fakeFileLaunch('tone-good.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

const THRESHOLDS = { liveHandlesAfterStop: 0, longTasksOver200ms: 3, p95FrameGapMs: 100, heapGrowthMB: 20 };

test('start/stop cycles leak nothing and a long session stays responsive and bounded', async ({ page, context, browser }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const stats = { tracksOpened: 0, tracksLive: 0, contexts: [] as AudioContext[], workersOpened: 0, workersLive: 0, longTasks: [] as number[], frameGaps: [] as number[] };
    w.__zema = stats;
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await gum(c);
      for (const t of s.getTracks()) {
        stats.tracksOpened++;
        stats.tracksLive++;
        t.addEventListener('ended', () => stats.tracksLive--, { once: true });
        const stop = t.stop.bind(t);
        t.stop = () => {
          if (t.readyState === 'live') stats.tracksLive--;
          stop();
        };
      }
      return s;
    };
    const AC = window.AudioContext;
    window.AudioContext = class extends AC {
      constructor(o?: AudioContextOptions) {
        super(o);
        stats.contexts.push(this);
      }
    } as typeof AudioContext;
    const W = window.Worker;
    window.Worker = class extends W {
      constructor(u: string | URL, o?: WorkerOptions) {
        super(u, o);
        stats.workersOpened++;
        stats.workersLive++;
        const t = this.terminate.bind(this);
        let ended = false;
        this.terminate = () => {
          if (!ended) stats.workersLive--;
          ended = true;
          t();
        };
      }
    } as typeof Worker;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => stats.longTasks.push(e.duration))).observe({ entryTypes: ['longtask'] });
  });

  await page.goto('/settings/audio');
  const start = page.getByRole('button', { name: 'Start microphone' });
  const live = () =>
    page.evaluate(() => {
      const s = (window as unknown as { __zema: { tracksLive: number; workersLive: number; contexts: AudioContext[] } }).__zema;
      return { tracks: s.tracksLive, workers: s.workersLive, contexts: s.contexts.filter((c) => c.state !== 'closed').length };
    });

  // 1) Repeated start/stop cycles.
  const CYCLES = 12;
  for (let i = 0; i < CYCLES; i++) {
    await start.click();
    await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
    await page.getByRole('button', { name: /Stop microphone/ }).click();
    await expect(start).toBeVisible();
  }
  await page.waitForTimeout(500);
  const afterCycles = await live();
  expect(afterCycles, 'media tracks, workers and audio contexts must all be released after stopping').toEqual({ tracks: 0, workers: 0, contexts: 0 });

  // 2) One long session with the pipeline running; measure main-thread health and heap.
  const cdp = await context.newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize / 1048576;
  };
  await start.click();
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
  await page.evaluate(() => {
    const s = (window as unknown as { __zema: { frameGaps: number[] } }).__zema;
    let last = performance.now();
    const tick = (now: number) => {
      s.frameGaps.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.waitForTimeout(15_000); // warm-up (JIT, caches) before the baseline
  const heapStart = await heap();
  const SESSION_S = 90;
  await page.waitForTimeout(SESSION_S * 1000);
  const heapEnd = await heap();
  const metrics = await page.evaluate(() => {
    const s = (window as unknown as { __zema: { longTasks: number[]; frameGaps: number[] } }).__zema;
    const gaps = [...s.frameGaps].sort((a, b) => a - b);
    return { longTasks: s.longTasks, p50: gaps[Math.floor(gaps.length * 0.5)] ?? 0, p95: gaps[Math.floor(gaps.length * 0.95)] ?? 0, p99: gaps[Math.floor(gaps.length * 0.99)] ?? 0, frames: gaps.length };
  });
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible(); // still running
  await page.getByRole('button', { name: /Stop microphone/ }).click();
  await page.waitForTimeout(500);
  const afterSession = await live();

  const over200 = metrics.longTasks.filter((d) => d > 200).length;
  const result = {
    generated: new Date().toISOString(),
    environment: { os: `${platform()} ${release()} ${arch()}`, cpu: cpus()[0]?.model ?? 'unknown', cores: cpus().length, memoryGB: Math.round(totalmem() / 1e9), browser: `Chromium ${browser.version()}`, input: 'Chrome fake capture device playing a synthetic 246.9 Hz harmonic tone (not a real voice)' },
    thresholds: THRESHOLDS,
    cycles: { count: CYCLES, liveAfter: afterCycles },
    session: { seconds: SESSION_S, liveAfterStop: afterSession, heapMBStart: Math.round(heapStart * 10) / 10, heapMBEnd: Math.round(heapEnd * 10) / 10, heapGrowthMB: Math.round((heapEnd - heapStart) * 10) / 10, longTasks: metrics.longTasks.length, longTasksOver200ms: over200, longestTaskMs: Math.round(Math.max(0, ...metrics.longTasks)), frames: metrics.frames, frameGapMs: { p50: Math.round(metrics.p50), p95: Math.round(metrics.p95), p99: Math.round(metrics.p99) } },
  };
  mkdirSync(resolve(import.meta.dirname, '../../docs/benchmarks'), { recursive: true });
  writeFileSync(resolve(import.meta.dirname, '../../docs/benchmarks/system-benchmark.json'), JSON.stringify(result, null, 2));
  const md = `# System benchmark (synthetic input)

Generated ${result.generated} by \`tests/e2e/long-session.spec.ts\`.

| | |
| --- | --- |
| OS | ${result.environment.os} |
| CPU | ${result.environment.cpu} (${result.environment.cores} threads) |
| Memory | ${result.environment.memoryGB} GB |
| Browser | ${result.environment.browser} |
| Input | ${result.environment.input} |

| Measure | Result | Target |
| --- | --- | --- |
| Start/stop cycles (${CYCLES}) → live media tracks / workers / audio contexts afterwards | ${afterCycles.tracks} / ${afterCycles.workers} / ${afterCycles.contexts} | 0 / 0 / 0 |
| ${SESSION_S} s session → live handles after stop | ${afterSession.tracks} / ${afterSession.workers} / ${afterSession.contexts} | 0 / 0 / 0 |
| Heap growth over ${SESSION_S} s (after GC, 15 s warm-up excluded) | ${result.session.heapGrowthMB} MB (${result.session.heapMBStart} → ${result.session.heapMBEnd}) | < ${THRESHOLDS.heapGrowthMB} MB |
| Main-thread long tasks (>50 ms) / over 200 ms / longest | ${result.session.longTasks} / ${over200} / ${result.session.longestTaskMs} ms | ≤ ${THRESHOLDS.longTasksOver200ms} over 200 ms |
| Animation frame gap p50 / p95 / p99 | ${result.session.frameGapMs.p50} / ${result.session.frameGapMs.p95} / ${result.session.frameGapMs.p99} ms (${metrics.frames} frames) | p95 < ${THRESHOLDS.p95FrameGapMs} ms |

This measures resource hygiene and responsiveness of the real capture → AudioWorklet → worker → UI path with a synthetic
input. It does **not** measure acoustic round-trip latency (needs a loopback rig) or behaviour on phones.
`;
  writeFileSync(resolve(import.meta.dirname, '../../docs/benchmarks/system-benchmark.md'), md);

  expect(afterSession).toEqual({ tracks: 0, workers: 0, contexts: 0 });
  expect(over200).toBeLessThanOrEqual(THRESHOLDS.longTasksOver200ms);
  expect(metrics.p95).toBeLessThan(THRESHOLDS.p95FrameGapMs);
  expect(heapEnd - heapStart).toBeLessThan(THRESHOLDS.heapGrowthMB);
});
