import type { Locator } from '@playwright/test';
import type { Point } from 'frameable-core';
import { accessibilityProblems } from './accessibility';
import { expect } from './editor';
import { test } from './examples';

async function middleOf(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('The element is not visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(locator: Locator, dx: number, dy: number) {
  const { mouse } = locator.page();
  const middle = await middleOf(locator);
  const from = { x: Math.round(middle.x), y: Math.round(middle.y) };
  await mouse.move(from.x, from.y);
  await mouse.down();
  await mouse.move(from.x + dx, from.y + dy, { steps: 8 });
  await mouse.up();
}

test('every example renders without problems', async ({ openExample }) => {
  const page = await openExample('useFrame');
  const names = await page.locator('nav a').allTextContents();
  expect(names.length).toBeGreaterThan(12);
  for (const name of names) {
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.locator('nav [aria-current]')).toHaveText(name);
    await expect(page.locator('main .canvas')).toBeVisible();
    expect(await accessibilityProblems(page), name).toEqual([]);
  }
});

test('an item stays under the pointer when it enters and leaves a turned parent', async ({
  openExample,
}) => {
  const page = await openExample('nested');
  const item = page.locator('.box');
  const inside = page.locator('.container .box');
  const dragAndCheck = async (dx: number, dy: number) => {
    const before = await middleOf(item);
    await drag(item, dx, dy);
    const after = await middleOf(item);
    expect(after.x - before.x).toBeCloseTo(dx, 0);
    expect(after.y - before.y).toBeCloseTo(dy, 0);
  };
  await dragAndCheck(280, 130);
  await expect(inside).toHaveCount(1);
  await dragAndCheck(40, 30);
  await expect(inside).toHaveCount(1);
  await dragAndCheck(-300, -170);
  await expect(inside).toHaveCount(0);
});

test('a new box finds a free place and none can cover another', async ({ openExample }) => {
  const page = await openExample('avoidFrames');
  const add = page.getByRole('button', { name: 'Add' });
  await add.click();
  await add.click();
  const boxes = page.locator('[data-frameable="move"]');
  await expect(boxes).toHaveCount(4);
  await drag(boxes.first(), 150, 90);
  const rects = await boxes.evaluateAll(elements =>
    elements.map(element => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return { left, top, right, bottom };
    })
  );
  for (const [index, a] of rects.entries())
    for (const b of rects.slice(index + 1)) {
      const isApart =
        a.right <= b.left + 0.01 ||
        b.right <= a.left + 0.01 ||
        a.bottom <= b.top + 0.01 ||
        b.bottom <= a.top + 0.01;
      expect(isApart).toBe(true);
    }
});
