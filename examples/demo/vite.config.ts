import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const src = (path: string) => decodeURIComponent(new URL(path, import.meta.url).pathname);

export default defineConfig({
  base: process.env.DEMO_BASE ?? '/',
  plugins: [react()],
  resolve: {
    alias: {
      'frameable-core/internal': src('../../packages/core/src/internal.ts'),
      'frameable-core': src('../../packages/core/src/index.ts'),
      'frameable/transformer.css': src('../../packages/react/src/transformer.css'),
      frameable: src('../../packages/react/src/index.ts'),
    },
  },
});
