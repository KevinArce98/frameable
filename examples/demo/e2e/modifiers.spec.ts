import type { Frame } from 'frameable-core';
import { expect, shifted, test } from './editor';

type Resize = {
  name: string;
  modifier?: 'Alt' | 'Shift';
  toggle?: string;
  expected: Partial<Frame>;
};

const inProportion = { x: 96, y: 96, width: 320, height: 233.85 };

const resizes: Resize[] = [
  { name: 'freely', expected: { x: 96, y: 96, width: 320, height: 200 } },
  {
    name: 'around its center with Alt',
    modifier: 'Alt',
    expected: { x: 36, y: 86, width: 380, height: 210 },
  },
  { name: 'in proportion with Shift', modifier: 'Shift', expected: inProportion },
  {
    name: 'in proportion when the ratio is locked',
    toggle: 'Lock aspect ratio',
    expected: inProportion,
  },
];

for (const { name, modifier, toggle, expected } of resizes)
  test(`a corner resizes a layer ${name}`, async ({ editor }) => {
    if (toggle) await editor.turnOn(toggle);
    const corner = await editor.centerOf(editor.handle('se'));
    await editor.drag(corner, shifted(corner, 60, 10), modifier);
    const { x, y, width, height } = await editor.frame('card');
    const round = (value: number) => Math.round(value * 100) / 100;
    expect({ x: round(x), y: round(y), width: round(width), height: round(height) }).toEqual(
      expected
    );
  });

test('Shift turns a layer in steps of 15 degrees', async ({ editor, page }) => {
  await editor.clickLayer('image');
  const handle = await editor.centerOf(page.locator('.frameable-rotate'));
  await editor.drag(handle, shifted(handle, 70, 30), 'Shift');
  const { rotation } = await editor.frame('image');
  expect(rotation).toBeGreaterThan(0);
  expect(rotation % 15).toBeCloseTo(0);
});

test('the outline turns a group around its center', async ({ editor, page }) => {
  await editor.clickLayer('image', 'Shift');
  const before = await editor.frames();
  const middle = await editor.centerOf(editor.outline);
  const handle = await editor.centerOf(page.locator('.frameable-rotate'));
  const radius = middle.y - handle.y;
  await editor.drag(handle, shifted(middle, radius, 0));
  const after = await editor.frames();
  expect(after.card.rotation - before.card.rotation).toBeCloseTo(90, 0);
  expect(after.image.rotation - before.image.rotation).toBeCloseTo(90, 0);
  expect(after.note).toEqual(before.note);
});

test('the keyboard resizes with Alt and turns with the brackets', async ({ editor, page }) => {
  await editor.layer('card').focus();
  const before = await editor.frame('card');
  await page.keyboard.press('Alt+ArrowRight');
  await page.keyboard.press('Alt+Shift+ArrowDown');
  const resized = { ...before, width: before.width + 1, height: before.height + 10 };
  await expect.poll(() => editor.frame('card')).toEqual(resized);
  await page.keyboard.press('ControlOrMeta+]');
  await page.keyboard.press('ControlOrMeta+]');
  await page.keyboard.press('ControlOrMeta+[');
  await expect.poll(() => editor.frame('card')).toEqual({ ...resized, rotation: 1 });
});

test('a marquee adds with Shift and takes away with Alt', async ({ editor }) => {
  const { image } = await editor.frames();
  const middle = await editor.centerOf(editor.layer('image'));
  const from = shifted(middle, image.width / 2 + 15, -image.height / 2 - 15);
  const to = shifted(middle, image.width / 2 - 30, image.height / 2 - 30);
  await editor.expectSelection('card');
  await editor.drag(from, to, 'Shift');
  await editor.expectSelection('card', 'image');
  await editor.drag(from, to, 'Alt');
  await editor.expectSelection('card');
});

test('the buttons zoom in and out around the middle of the canvas', async ({ editor }) => {
  await editor.button('Zoom in').click();
  await expect.poll(async () => (await editor.viewport()).zoom).toBeGreaterThan(1);
  await editor.button('Zoom out').click();
  await expect.poll(async () => (await editor.viewport()).zoom).toBeCloseTo(1);
  const { pan } = await editor.viewport();
  expect(Math.abs(pan.x) + Math.abs(pan.y)).toBeLessThan(1);
});
