import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const consumer = mkdtempSync(join(tmpdir(), 'verify-dist-'));
const modules = join(consumer, 'node_modules');

const packages = [
  { folder: 'core', name: 'frameable-core', exports: ['resize', 'snapToFrames'] },
  {
    folder: 'react',
    name: 'frameable',
    exports: ['Surface', 'useFrame', 'resize'],
    isBinding: true,
  },
  {
    folder: 'vue',
    name: 'frameable-vue',
    exports: ['Surface', 'useFrame', 'resize'],
    isBinding: true,
  },
];

const runInConsumer = (file, args = []) =>
  execFileSync(process.execPath, [file, ...args], { cwd: consumer, encoding: 'utf8' });

const readDist = (name, file) => readFileSync(join(modules, name, 'dist', file), 'utf8');

function install({ folder, name }) {
  const source = join(root, 'packages', folder);
  const target = join(modules, name);
  mkdirSync(target, { recursive: true });
  const { filename } = JSON.parse(
    execFileSync('pnpm', ['pack', '--json', '--pack-destination', consumer], {
      cwd: source,
      encoding: 'utf8',
    })
  );
  execFileSync('tar', ['-xzf', filename, '-C', target, '--strip-components=1']);
}

function checkFiles({ name, isBinding }) {
  const folder = join(modules, name);
  if (isBinding)
    assert.ok(
      readdirSync(join(folder, 'dist')).includes('transformer.css.d.ts'),
      `${name} has no types for its stylesheet`
    );
  const manifest = readFileSync(join(folder, 'package.json'), 'utf8');
  assert.ok(!manifest.includes('"workspace:'), `${name} publishes a workspace range`);
  assert.ok(readdirSync(folder).includes('LICENSE'), `${name} has no LICENSE`);
  for (const file of readdirSync(join(folder, 'dist')))
    assert.ok(
      !/from ['"]frameable-interactions|require\(['"]frameable-interactions/.test(
        readFileSync(join(folder, 'dist', file), 'utf8')
      ),
      `${name}/dist/${file} imports a private package`
    );
  if (isBinding) assert.ok(readdirSync(join(folder, 'dist')).includes('transformer.css'));
}

function checkRuntime({ name, exports, isBinding }) {
  writeFileSync(
    join(consumer, 'esm.mjs'),
    `import * as all from '${name}';\nconsole.log(JSON.stringify(Object.keys(all)));`
  );
  writeFileSync(
    join(consumer, 'cjs.cjs'),
    `console.log(JSON.stringify(Object.keys(require('${name}'))));${
      isBinding ? `\nrequire.resolve('${name}/transformer.css');` : ''
    }`
  );
  const names = file =>
    JSON.parse(runInConsumer(file))
      .filter(key => key !== 'default' && key !== 'module.exports')
      .sort();
  const esm = names('esm.mjs');
  assert.deepEqual(names('cjs.cjs'), esm, `${name} exports differ between ESM and CommonJS`);
  for (const expected of exports) assert.ok(esm.includes(expected), `${name} lacks ${expected}`);
  return esm.length;
}

function checkTypes() {
  const source = packages
    .map(
      ({ name }, index) =>
        `import { resize as resize${index}, type Frame as Frame${index} } from '${name}';
export const frame${index}: Frame${index} = resize${index}({ x: 0, y: 0, width: 1, height: 1, rotation: 0 }, { handle: 'se', delta: { x: 1, y: 1 } });
// @ts-expect-error
export const wrong${index}: Frame${index} = { x: 'a' };`
    )
    .join('\n');
  for (const file of ['types.mts', 'types.cts']) writeFileSync(join(consumer, file), source);
  runInConsumer(join(root, 'node_modules/typescript/bin/tsc'), [
    ...['--noEmit', '--strict', '--skipLibCheck', '--module', 'nodenext', '--jsx', 'react-jsx'],
    ...['--lib', 'es2022,dom,dom.iterable', 'types.mts', 'types.cts'],
  ]);
}

try {
  packages.forEach(install);
  for (const name of ['react', 'react-dom'])
    symlinkSync(join(root, 'packages/react/node_modules', name), join(modules, name));
  symlinkSync(join(root, 'packages/vue/node_modules/vue'), join(modules, 'vue'));
  mkdirSync(join(modules, '@types'));
  symlinkSync(
    join(root, 'packages/react/node_modules/@types/react'),
    join(modules, '@types/react')
  );
  packages.forEach(checkFiles);
  checkRuntime({ name: 'frameable-core/internal', exports: ['framesEqual'] });
  for (const file of ['client.js', 'client.cjs'])
    assert.match(
      readDist('frameable', file),
      /^("use strict";\s*)?['"]use client['"];/,
      `frameable/dist/${file} lost its directive`
    );
  for (const file of ['index.js', 'index.cjs']) {
    const entry = readDist('frameable', file);
    assert.ok(!entry.includes('use client'), `frameable/dist/${file} is a client module`);
    assert.ok(!/['"]react/.test(entry), `frameable/dist/${file} loads React by itself`);
  }
  const definitions = readDist('frameable-vue', 'index.js').match(/.{0,14}defineComponent\d*\(\{/g);
  assert.equal(definitions?.length, 3, 'frameable-vue defines another number of components');
  for (const definition of definitions)
    assert.match(definition, /@__PURE__/, 'frameable-vue has a component that bundlers keep');
  const counts = packages.map(entry => `${entry.name}: ${checkRuntime(entry)} exports`);
  checkTypes();
  process.stdout.write(`${counts.join('\n')}\n`);
} catch (error) {
  process.stderr.write(`${error.stdout ?? ''}${error.stderr ?? ''}\n`);
  throw error;
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
