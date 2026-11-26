/**
 * Generates original synthetic audio fixtures and starts the real worker
 * (PostgreSQL queue) for the duration of the E2E run.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeWav, harmonicTone, placeEvents, renderDrumHit, renderNotes, renderPluck, renderShake } from '../../packages/audio-engine/src';

export const FIXTURES = resolve(import.meta.dirname, '../../test-results/fixtures');
const SR = 48000;
/** Target of the `sustain-4` exercise with no vocal profile: tonic A3 (57) + 2 = B3. */
export const B3 = 246.9417;

export default async function globalSetup() {
  // Guard: the E2E target must really be ZEMA (never another app that happens to own the port).
  const url = `http://localhost:${process.env.ZEMA_E2E_WEB_PORT ?? '5273'}`;
  const head = await fetch(url).then((r) => r.text()).catch(() => '');
  if (head && !/<title>ZEMA/.test(head)) throw new Error(`Refusing to run E2E: ${url} is not ZEMA (set ZEMA_E2E_WEB_PORT).`);

  mkdirSync(FIXTURES, { recursive: true });
  const seconds = 90;
  writeFileSync(resolve(FIXTURES, 'tone-good.wav'), encodeWav([harmonicTone(B3, SR, SR * seconds, 6, 0.3)], SR));
  writeFileSync(resolve(FIXTURES, 'tone-flat.wav'), encodeWav([harmonicTone(B3 * 2 ** (-80 / 1200), SR, SR * seconds, 6, 0.3)], SR));
  writeFileSync(resolve(FIXTURES, 'silence.wav'), encodeWav([new Float32Array(SR * seconds)], SR));
  const notes = [
    { start: 0.3, duration: 0.6, hz: 220 },
    { start: 0.9, duration: 0.6, hz: 246.94 },
    { start: 1.5, duration: 0.8, hz: 277.18 },
    { start: 2.8, duration: 1.0, hz: 246.94 },
  ];
  writeFileSync(resolve(FIXTURES, 'melody.wav'), encodeWav([renderNotes(notes, { sampleRate: 22050, harmonics: [1, 0.5, 0.33, 0.25, 0.2, 0.16] })], 22050));

  // Instrument fixtures (synthetic). Events repeat for 60 s so the looping fake capture device always has material.
  const every = (period: number, offset = 0.4) => Array.from({ length: Math.floor((60 - offset) / period) }, (_, i) => offset + i * period);
  writeFileSync(resolve(FIXTURES, 'kebero-strikes.wav'), encodeWav([placeEvents(renderDrumHit('left', SR), every(1.0), SR, 60)], SR));
  writeFileSync(resolve(FIXTURES, 'tsenatsil-shakes.wav'), encodeWav([placeEvents(renderShake(SR), every(1.2), SR, 60)], SR));
  writeFileSync(resolve(FIXTURES, 'pluck-g3.wav'), encodeWav([placeEvents(renderPluck(196, SR, 1.4), every(1.5), SR, 60)], SR));

  const worker = spawn('uv', ['run', '--package', 'zema-worker', 'python', '-m', 'zema_worker'], {
    cwd: resolve(import.meta.dirname, '../..'),
    env: { ...process.env, ZEMA_QUEUE_BACKEND: 'postgres' },
    stdio: 'ignore',
    shell: process.platform === 'win32',
    detached: process.platform !== 'win32',
  });
  return async () => {
    if (process.platform === 'win32' && worker.pid) spawn('taskkill', ['/pid', String(worker.pid), '/t', '/f'], { stdio: 'ignore' });
    else if (worker.pid) process.kill(-worker.pid);
  };
}
