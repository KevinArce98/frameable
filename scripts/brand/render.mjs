import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { renderHero } from './hero.mjs';
import { renderLogo } from './logo.mjs';
import { SOCIAL, renderSocial } from './social.mjs';
import { renderZoom } from './zoom.mjs';

const root = join(import.meta.dirname, '..', '..');
const assets = join(root, 'assets');
const demoPublic = join(root, 'examples/demo/public');

const vue = { name: 'frameable-vue', squeeze: { x: -340, y: -20 } };
const core = { name: 'frameable-core', squeeze: { x: -340, y: -20 } };

const drawings = {
  'logo.svg': renderLogo(),
  'hero.svg': renderHero({ animated: true }),
  'hero-still.svg': renderHero({ animated: false }),
  'hero-vue.svg': renderHero({ animated: true, ...vue }),
  'hero-vue-still.svg': renderHero({ animated: false, ...vue }),
  'hero-core.svg': renderHero({ animated: true, ...core }),
  'hero-core-still.svg': renderHero({ animated: false, ...core }),
  'zoom.svg': renderZoom({ animated: true }),
  'zoom-still.svg': renderZoom({ animated: false }),
};

const files = {
  ...Object.fromEntries(
    Object.entries(drawings).map(([file, svg]) => [join(assets, file), `${svg}\n`])
  ),
  [join(demoPublic, 'logo.svg')]: `${drawings['logo.svg']}\n`,
};

function check() {
  const old = Object.entries(files).filter(([path, svg]) => readFileSync(path, 'utf8') !== svg);
  if (old.length === 0) return;
  console.error(`Run pnpm brand, these images are old:\n${old.map(([path]) => path).join('\n')}`);
  process.exitCode = 1;
}

async function screenshotSocial() {
  const { chromium } = createRequire(join(root, 'examples/demo/package.json'))('@playwright/test');
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: SOCIAL });
  await page.setContent(`<body style="margin:0">${renderSocial()}</body>`);
  const image = await page.screenshot();
  await browser.close();
  return image;
}

async function render() {
  const social = await screenshotSocial();
  mkdirSync(assets, { recursive: true });
  mkdirSync(demoPublic, { recursive: true });
  for (const [path, svg] of Object.entries(files)) writeFileSync(path, svg);
  for (const folder of [assets, demoPublic])
    writeFileSync(join(folder, 'social-preview.png'), social);
}

if (process.argv.includes('--check')) check();
else await render();
