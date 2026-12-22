import { LAYERS, expect, shifted, test } from './editor';

test('drags a group by the distance on screen at 200% zoom and with a pan', async ({
  editor,
  page,
}) => {
  await editor.clickLayer('image', 'Shift');
  await editor.expectSelection('card', 'image');
  for (let i = 0; i < 4; i += 1) await editor.button('Zoom in').click();
  await page.mouse.move(700, 500);
  await page.mouse.wheel(60, 40);
  await expect.poll(async () => (await editor.viewport()).zoom).toBe(2);
  const before = await editor.frames();
  const from = await editor.centerOf(editor.layer('image'));
  await editor.drag(from, shifted(from, 100, 40));
  const after = await editor.frames();
  for (const id of ['card', 'image'] as const) {
    expect(after[id].x - before[id].x).toBeCloseTo(50, 1);
    expect(after[id].y - before[id].y).toBeCloseTo(20, 1);
  }
  expect(after.note).toEqual(before.note);
  await editor.expectSelection('card', 'image');
});

test('drags inside a parent with CSS zoom', async ({ editor }) => {
  await editor.turnOn('CSS zoom on the parent');
  const before = await editor.frame('image');
  const from = await editor.centerOf(editor.layer('image'));
  await editor.drag(from, shifted(from, 60, 30));
  const after = await editor.frame('image');
  expect(Math.abs(after.x - before.x - 100)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y - 50)).toBeLessThan(1);
});

test('keeps the ratio of a group resized from its outline', async ({ editor }) => {
  await editor.clickLayer('image', 'Shift');
  const ratio = async () => {
    const box = await editor.outline.evaluate(({ style }: HTMLElement) => ({
      width: parseFloat(style.width),
      height: parseFloat(style.height),
    }));
    return { ...box, ratio: box.width / box.height };
  };
  const before = await ratio();
  const handle = await editor.centerOf(editor.page.locator('.frameable-handle--se'));
  await editor.drag(handle, shifted(handle, -60, -40));
  const after = await ratio();
  expect(after.width).toBeLessThan(before.width - 30);
  expect(after.ratio).toBeCloseTo(before.ratio, 3);
});

test('a click on a group member leaves only that member selected', async ({ editor }) => {
  await editor.selectAll();
  await editor.clickLayer('image');
  await editor.expectSelection('image');
});

test('a shift press that turns into a drag moves the new group', async ({ editor, page }) => {
  const before = await editor.frames();
  const from = await editor.centerOf(editor.layer('image'));
  await page.keyboard.down('Shift');
  await editor.press(from);
  await page.keyboard.up('Shift');
  await editor.moveTo(shifted(from, 30, 0));
  await editor.release();
  await editor.expectSelection('card', 'image');
  const after = await editor.frames();
  expect(after.card.x - before.card.x).toBeCloseTo(30, 1);
  expect(after.image.x - before.image.x).toBeCloseTo(30, 1);
  await expect(editor.active).toHaveCount(0);
});

test('a marquee selects and a click on the canvas clears', async ({ editor }) => {
  await editor.click({ x: 900, y: 650 });
  await editor.expectSelection();
  await editor.drag({ x: 360, y: 100 }, { x: 1010, y: 460 });
  await editor.expectSelection(...LAYERS);
});

test('Escape puts a dragged layer back', async ({ editor, page }) => {
  const before = await editor.frame('image');
  const from = await editor.centerOf(editor.layer('image'));
  await editor.press(from);
  await editor.moveTo(shifted(from, 80, 40));
  await expect.poll(async () => (await editor.frame('image')).x).toBeGreaterThan(before.x + 70);
  await page.keyboard.press('Escape');
  await expect.poll(() => editor.frame('image')).toEqual(before);
  await editor.release();
  expect(await editor.frame('image')).toEqual(before);
});

test('resize cursors follow the rotation', async ({ editor }) => {
  await editor.clickLayer('image');
  const top = editor.page.locator('.handle[data-frameable-handle="n"]');
  await expect(top).toHaveCSS('cursor', 'ns-resize');
  await editor.setField('rotation', 45);
  await expect(top).toHaveCSS('cursor', 'nesw-resize');
  await editor.setField('rotation', 90);
  await expect(top).toHaveCSS('cursor', 'ew-resize');
});
