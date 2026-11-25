import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/audio-engine',
      'packages/music-engine',
      'packages/i18n',
      'packages/ui',
      'apps/web',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
    },
  },
});
