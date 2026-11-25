#!/usr/bin/env node
/**
 * Starts the API (FastAPI, :8000) and web app (Vite, :5173) together.
 * Optional: --worker also starts the background worker (requires Redis).
 * Ctrl+C stops everything. Works on Windows and Linux.
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const shell = process.platform === 'win32';
const procs = [
  ['api', 'uv', ['run', '--package', 'zema-api', 'uvicorn', 'zema_api.main:app', '--reload', '--port', '8000', '--app-dir', 'services/api/src']],
  ['web', 'pnpm', ['--filter', '@zema/web', 'dev']],
];
if (process.argv.includes('--worker')) procs.push(['worker', 'uv', ['run', '--package', 'zema-worker', 'python', '-m', 'zema_worker']]);

const children = procs.map(([name, cmd, args]) => {
  const child = spawn(cmd, args, { cwd: ROOT, shell, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = `[${name}]`.padEnd(9);
  const pipe = (stream, out) =>
    stream.on('data', (buf) => {
      for (const line of buf.toString().split(/\r?\n/)) if (line.trim()) out.write(`${prefix}${line}\n`);
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}exited with code ${code}`);
    shutdown(code ?? 0);
  });
  return child;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (!c.killed) c.kill();
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
