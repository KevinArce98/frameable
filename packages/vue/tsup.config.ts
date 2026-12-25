import { copyFile } from 'node:fs/promises';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  external: ['vue', /^frameable-core/],
  noExternal: [/^frameable-interactions/],
  onSuccess: async () => {
    await copyFile('../react/src/transformer.css', 'dist/transformer.css');
  },
});
