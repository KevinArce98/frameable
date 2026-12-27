import { copyFile, readFile } from 'node:fs/promises';
import { defineConfig } from 'tsup';

const DEFINITION = '= defineComponent(';

const letBundlersDropComponents = {
  name: 'let-bundlers-drop-components',
  setup(build: {
    onLoad: (
      options: { filter: RegExp },
      callback: (file: { path: string }) => Promise<{ contents: string; loader: 'ts' }>
    ) => void;
  }) {
    build.onLoad({ filter: /packages\/vue\/src\/\w+\.ts$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8');
      const contents = source.replaceAll(DEFINITION, DEFINITION.replace(' ', ' /* @__PURE__ */ '));
      return { contents, loader: 'ts' };
    });
  },
};

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  external: ['vue', /^frameable-core/],
  noExternal: [/^frameable-interactions/],
  esbuildPlugins: [letBundlersDropComponents],
  onSuccess: async () => {
    await copyFile('../react/src/transformer.css', 'dist/transformer.css');
  },
});
