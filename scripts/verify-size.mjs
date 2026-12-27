import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = join(import.meta.dirname, '..');
const store = join(root, 'node_modules/.pnpm');
const esbuildFolder = readdirSync(store).findLast(name => name.startsWith('esbuild@'));
if (!esbuildFolder) throw new Error('esbuild is not installed');
const { build } = createRequire(import.meta.url)(
  join(store, esbuildFolder, 'node_modules/esbuild')
);

const dist = folder => join(root, 'packages', folder, 'dist/index.js');
const readme = path => readFileSync(join(root, path), 'utf8');
const claimIn = (path, pattern) => Number(pattern.exec(readme(path))?.[1]);
const BADGE = /\[!\[([\d.]+) kB min\+gzip\]/;

const bundles = [
  {
    name: 'frameable',
    code: `export * from '${dist('react')}'`,
    claim: claimIn('README.md', BADGE),
  },
  {
    name: 'useFrame and Surface',
    code: `export { useFrame, Surface } from '${dist('react')}'`,
    claim: claimIn('README.md', /`useFrame` and `Surface` takes ([\d.]+) kB/),
  },
  {
    name: 'frameable-vue',
    code: `export * from '${dist('vue')}'`,
    claim: claimIn('packages/vue/README.md', BADGE),
  },
  {
    name: 'frameable-core',
    code: `export * from '${dist('core')}'`,
    claim: claimIn('packages/core/README.md', BADGE),
  },
];

async function measure(code) {
  const { outputFiles } = await build({
    stdin: { contents: code, resolveDir: root, loader: 'js' },
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'vue'],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return gzipSync(outputFiles[0].contents, { level: 9 }).length / 1000;
}

const TOLERANCE = 0.2;
const wrong = [];
for (const { name, code, claim } of bundles) {
  const size = await measure(code);
  console.log(`${name}: ${size.toFixed(1)} kB, the README says ${claim} kB`);
  if (!(Math.abs(size - claim) <= TOLERANCE)) wrong.push(name);
}
if (wrong.length > 0) {
  console.error(`Update the size in the README of: ${wrong.join(', ')}`);
  process.exitCode = 1;
}
