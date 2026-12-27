import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const src = (path: string) => decodeURIComponent(new URL(path, import.meta.url).pathname);

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      'frameable-core/internal': src('../../packages/core/src/internal.ts'),
      'frameable-core': src('../../packages/core/src/index.ts'),
      'frameable-vue/transformer.css': src('../../packages/react/src/transformer.css'),
      'frameable-vue': src('../../packages/vue/src/index.ts'),
    },
  },
});
