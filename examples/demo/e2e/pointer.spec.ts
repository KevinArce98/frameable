import type { Locator } from '@playwright/test';
import { expect, shifted, test } from './editor';

declare global {
  interface Window {
    lags: number[];
  }
}

const clicksOn = (locator: Locator) =>
  locator.evaluate(element => {
    let clicks = 0;
    const count = () => element.setAttribute('data-clicks', String(clicks++));
    count();
    element.addEventListener('click', count);
  });

test('a drag does not click the layer, and a click does', async ({ editor, page }) => {
  const layer = editor.layer('note');
  await clicksOn(layer);
  const from = await editor.centerOf(layer);
  await editor.drag(from, shifted(from, 60, 20));
  await expect(layer).toHaveAttribute('data-clicks', '0');

  await editor.press(shifted(from, 60, 20));
  await editor.moveTo(shifted(from, 120, 20));
  await page.keyboard.press('Escape');
  await editor.release();
  await expect(layer).toHaveAttribute('data-clicks', '0');

  await editor.click(shifted(from, 60, 20));
  await expect(layer).toHaveAttribute('data-clicks', '1');
});

test('a layer is painted where the pointer is, not one frame later', async ({ editor, page }) => {
  const layer = editor.layer('note');
  const from = await editor.centerOf(layer);
  await layer.evaluate((element, x) => {
    const { style } = element as HTMLElement;
    const start = parseFloat(style.left);
    let expected = start;
    window.lags = [];
    window.addEventListener('pointermove', ({ clientX, buttons }) => {
      if (buttons === 0) return;
      expected = start + clientX - x;
      requestAnimationFrame(() => window.lags.push(Math.round(expected - parseFloat(style.left))));
    });
  }, from.x);
  await editor.press(from);
  for (let step = 1; step <= 20; step += 1) await page.mouse.move(from.x + step * 8, from.y);
  await expect.poll(() => page.evaluate(() => window.lags.length)).toBe(20);
  expect(await page.evaluate(() => window.lags.filter(lag => lag !== 0))).toEqual([]);
  await editor.release();
});

test('a layer stays under the pointer while the canvas pans at its edge', async ({ editor }) => {
  const layer = editor.layer('note');
  const from = await editor.centerOf(layer);
  const edge = { x: 1276, y: from.y };
  await editor.press(from);
  await editor.moveTo(edge);
  const distances = await layer.evaluate(async (element, x) => {
    const painted = () =>
      new Promise(resolve => {
        const channel = new MessageChannel();
        channel.port1.addEventListener('message', resolve, { once: true });
        channel.port1.start();
        requestAnimationFrame(() => channel.port2.postMessage(null));
      });
    const measured: number[] = [];
    for (let frame = 0; frame < 20; frame += 1) {
      await painted();
      const { left, width } = element.getBoundingClientRect();
      measured.push(Math.round(left + width / 2 - x));
    }
    return measured;
  }, edge.x);
  await editor.release();
  expect((await editor.viewport()).pan.x).toBeLessThan(-100);
  expect(distances.filter(distance => Math.abs(distance) > 1)).toEqual([]);
});

for (const width of [375, 320])
  test(`the toolbar fits a phone that is ${width} px wide`, async ({ editor, page }) => {
    await page.setViewportSize({ width, height: 740 });
    await expect(editor.button('Undo')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Source on GitHub' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
