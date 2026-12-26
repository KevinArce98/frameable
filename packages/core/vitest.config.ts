import { defineConfig } from 'vitest/config';

const SEED_IN_CI = 1;

export default defineConfig({
  test: {
    setupFiles: './test/setup.ts',
    provide: { seed: process.env.CI ? SEED_IN_CI : null },
  },
});
