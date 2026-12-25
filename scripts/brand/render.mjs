import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { renderHero } from './hero.mjs';
import { renderLogo } from './logo.mjs';
import { SOCIAL, renderSocial } from './social.mjs';
import { renderZoom } from './zoom.mjs';

const root = join(import.meta.dirname, '..', '..');
const assets = join(root, 'assets');
const demoPublic = join(root, 'examples/demo/public');
const { chromium } = createRequire(join(root, 'examples/demo/package.json'))('@playwright/test');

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

mkdirSync(assets, { recursive: true });
for (const [file, svg] of Object.entries(drawings)) writeFileSync(join(assets, file), `${svg}\n`);

mkdirSync(demoPublic, { recursive: true });
writeFileSync(join(demoPublic, 'logo.svg'), `${drawings['logo.svg']}\n`);

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: SOCIAL });
await page.setContent(`<body style="margin:0">${renderSocial()}</body>`);
await page.screenshot({ path: join(assets, 'social-preview.png') });
await browser.close();
