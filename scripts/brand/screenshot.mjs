import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const demo = join(root, 'examples/demo');
const fromDemo = createRequire(join(demo, 'package.json'));
const { chromium } = fromDemo('@playwright/test');
const { createServer } = await import(fromDemo.resolve('vite'));

const TOPBAR = 56;
const SIZE = { width: 1440, height: 745 };
const WARP = { nw: [4, 0], ne: [2, 18], se: [-10, -16], sw: [-16, 12] };

const middleOf = async locator => {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height / 2 };
};

async function pull(page, locator, [dx, dy]) {
  const { x, y } = await middleOf(locator);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
}

async function warpNote(page) {
  const toggle = page.locator('.toggle', { hasText: 'Skew and warp' });
  await toggle.click();
  await page.locator('[data-frameable-item="note"]').click();
  for (const [corner, distance] of Object.entries(WARP)) {
    await pull(page, page.locator(`[data-frameable-corner="${corner}"]`), distance);
    await page.mouse.up();
  }
  await toggle.click();
}

const server = await createServer({ root: demo, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: SIZE.width, height: SIZE.height + TOPBAR },
    deviceScaleFactor: 2,
  });
  await page.goto(`${server.resolvedUrls.local[0]}?on=layers,board`);
  await page.waitForFunction(() => document.fonts.ready.then(() => true));
  await warpNote(page);
  await pull(page, page.locator('[data-frameable-item="image"]'), [-30, -28]);
  await page.locator('.frameable-guide').first().waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: join(root, 'assets/demo.png'),
    clip: { x: 0, y: TOPBAR, ...SIZE },
  });
  await page.mouse.up();
} finally {
  await browser.close();
  await server.close();
}
