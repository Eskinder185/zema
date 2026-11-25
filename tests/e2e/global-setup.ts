/**
 * Generates original synthetic audio fixtures and starts the real worker
 * (PostgreSQL queue) for the duration of the E2E run.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeWav, harmonicTone, renderNotes } from '../../packages/audio-engine/src';

export const FIXTURES = resolve(import.meta.dirname, '../../test-results/fixtures');
const SR = 48000;
/** Target of the `sustain-4` exercise with no vocal profile: tonic A3 (57) + 2 = B3. */
export const B3 = 246.9417;

export default async function globalSetup() {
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
