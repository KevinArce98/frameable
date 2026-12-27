import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      'frameable-core/internal': fileURLToPath(new URL('../core/src/internal.ts', import.meta.url)),
      'frameable-core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './test/setup.ts',
    restoreMocks: true,
    unstubGlobals: true,
  },
});
