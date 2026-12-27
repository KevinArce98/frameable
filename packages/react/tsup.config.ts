import { copyFile } from 'node:fs/promises';
import { defineConfig } from 'tsup';

const keepClientSeparate = {
  name: 'keep-client-separate',
  setup(build: {
    initialOptions: { format?: string };
    onResolve: (
      options: { filter: RegExp },
      callback: () => { path: string; external: true }
    ) => void;
  }) {
    const path = build.initialOptions.format === 'cjs' ? './client.cjs' : './client.js';
    build.onResolve({ filter: /^\.\/client$/ }, () => ({ path, external: true }));
  },
};

export default defineConfig({
  entry: ['src/index.ts', 'src/client.ts'],
  format: ['esm', 'cjs'],
  dts: { entry: 'src/index.ts' },
  clean: true,
  splitting: false,
  external: ['react', 'react-dom', /^frameable-core/],
  noExternal: [/^frameable-interactions/],
  esbuildPlugins: [keepClientSeparate],
  onSuccess: async () => {
    await copyFile('src/transformer.css', 'dist/transformer.css');
  },
});
