import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Benchmark harness (not part of the unit suite): `pnpm bench:audio`. */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: { include: ['bench/**/*.bench-test.ts'], environment: 'node', testTimeout: 600_000 },
});
