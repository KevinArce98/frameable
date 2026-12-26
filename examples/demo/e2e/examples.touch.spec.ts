import type { Page } from '@playwright/test';
import type { Point } from 'frameable-core';
import { expect, shifted } from './editor';
import { test as base } from './examples';
import { Fingers } from './fingers';

const PHONE = { width: 420, height: 700 };
const ONE_COLUMN = `
  nav { display: none !important }
  #root { grid-template-columns: 1fr !important; height: 1600px !important }
`;

const test = base.extend<{ fingers: Fingers }>({
  hasTouch: true,
  viewport: PHONE,
  fingers: async ({ page }, provide) => {
    await provide(new Fingers(await page.context().newCDPSession(page)));
  },
});

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);

const tasks = (page: Page) => page.getByRole('listitem').allTextContents();

async function middleOf(page: Page, selector: string): Promise<Point> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} is not visible`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

test('a swipe over a sortable list scrolls the page', async ({ openExample, fingers }) => {
  const page = await openExample('useSortable');
  await page.addStyleTag({ content: ONE_COLUMN });
  const from = await middleOf(page, '[role="listitem"]');
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 0, -60));
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
  await fingers.lift();
  await expect(page.locator('[data-frameable-sorting]')).toHaveCount(0);
  expect(await tasks(page)).toEqual(['Plan', 'Build', 'Ship']);
});

test('a finger that rests on a sortable item lifts it and the page stays', async ({
  openExample,
  fingers,
}) => {
  const page = await openExample('useSortable');
  await page.addStyleTag({ content: ONE_COLUMN });
  const from = await middleOf(page, '[role="listitem"]');
  await fingers.press(from);
  await expect(page.locator('[data-frameable-sorting]')).toHaveText('Plan');
  await fingers.glideTo(shifted(from, 0, 110));
  await fingers.lift();
  await expect.poll(() => tasks(page)).toEqual(['Build', 'Ship', 'Plan']);
  expect(await scrolled(page)).toBe(0);
});

test('one finger pans a canvas that is only a surface, on a page that scrolls', async ({
  openExample,
  fingers,
}) => {
  const page = await openExample('useViewport');
  await page.addStyleTag({ content: ONE_COLUMN });
  const content = page.locator('.canvas > div');
  await fingers.press({ x: 300, y: 500 });
  await fingers.glideTo({ x: 260, y: 420 });
  await fingers.lift();
  await expect(content).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -40, -80)');
  expect(await scrolled(page)).toBe(0);
  const frame = page.locator('.frameable-transformer');
  const from = await middleOf(page, '.frameable-transformer');
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 30, 40));
  await fingers.lift();
  await expect(frame).toHaveCSS('left', '110px');
  await expect(frame).toHaveCSS('top', '120px');
  await expect(content).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -40, -80)');
});
