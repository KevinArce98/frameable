import { expect, shifted, test } from './editor';

test('undo and redo walk through drags, fields and new shapes', async ({ editor, page }) => {
  await expect(editor.button('Undo')).toBeDisabled();
  const initial = await editor.frame('card');
  const from = shifted(await editor.centerOf(editor.layer('card').locator('.layer__title')), 0, 0);
  await editor.drag(from, shifted(from, 40, 30));
  const dragged = await editor.frame('card');
  expect(dragged).toEqual({ ...initial, x: initial.x + 40, y: initial.y + 30 });
  await editor.setField('width', 300);
  await editor.button('Draw a shape').click();
  await editor.drag({ x: 1000, y: 480 }, { x: 1100, y: 580 });
  await expect(editor.layer('layer-4')).toBeVisible();

  await editor.button('Undo').click();
  await expect(editor.layer('layer-4')).toHaveCount(0);
  await page.locator('body').press('ControlOrMeta+z');
  await expect.poll(() => editor.frame('card')).toEqual(dragged);
  await page.locator('body').press('ControlOrMeta+z');
  await expect.poll(() => editor.frame('card')).toEqual(initial);
  await expect(editor.button('Undo')).toBeDisabled();

  await page.locator('body').press('ControlOrMeta+Shift+z');
  await expect.poll(() => editor.frame('card')).toEqual(dragged);
  await editor.button('Redo').click();
  await editor.button('Redo').click();
  await expect(editor.layer('layer-4')).toBeVisible();
  await expect(editor.button('Redo')).toBeDisabled();
});

test('a canceled drag leaves nothing to undo, and a copy is one step', async ({ editor, page }) => {
  const title = editor.layer('card').locator('.layer__title');
  const from = await editor.centerOf(title);
  await editor.press(from);
  await editor.moveTo(shifted(from, 60, 0));
  await page.keyboard.press('Escape');
  await editor.release();
  await expect(editor.button('Undo')).toBeDisabled();

  await editor.drag(from, shifted(from, 80, 40), 'Alt');
  await expect(page.locator('.layer')).toHaveCount(4);
  await editor.button('Undo').click();
  await expect(page.locator('.layer')).toHaveCount(3);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a field stops at the artboard', async ({ editor }) => {
  await editor.turnOn('Keep inside the artboard');
  await editor.field('x').fill('5000');
  await editor.field('x').press('Enter');
  await expect.poll(async () => (await editor.frame('card')).x).toBe(460);
});
