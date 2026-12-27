import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const { resolve } = createRequire(import.meta.url);
const oldest = (name: string) => dirname(resolve(`${name}/package.json`));

export default defineConfig({
  root: fromRoot('packages/react'),
  resolve: {
    alias: {
      '@testing-library/react': oldest('@testing-library/react'),
      'react-dom': oldest('react-dom'),
      react: oldest('react'),
      'frameable-core/internal': fromRoot('packages/core/src/internal.ts'),
      'frameable-core': fromRoot('packages/core/src/index.ts'),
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
