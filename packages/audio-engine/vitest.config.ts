import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'audio-engine',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
