import { expect, shifted, test } from './editor';

test('draws a shape over the layers, selects it and leaves the tool', async ({ editor, page }) => {
  const tool = editor.button('Draw a shape');
  await tool.click();
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  const before = await editor.frames();
  const from = await editor.centerOf(editor.layer('image'));
  await editor.press(from);
  await editor.moveTo(shifted(from, -100, 60));
  await expect(page.locator('.marquee')).toBeVisible();
  await editor.release();
  await editor.expectSelection('layer-4');
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  expect(await editor.frame('layer-4')).toEqual({
    x: 450,
    y: 260,
    width: 100,
    height: 60,
    rotation: 0,
  });
  expect(await editor.frames()).toEqual(before);
});

test('draws a square with Shift and nothing after Escape', async ({ editor, page }) => {
  await editor.button('Draw a shape').click();
  await editor.press({ x: 1100, y: 600 });
  await editor.moveTo({ x: 1180, y: 640 });
  await page.keyboard.press('Escape');
  await editor.release();
  await expect(page.locator('.layer')).toHaveCount(3);
  await editor.drag({ x: 1100, y: 600 }, { x: 1180, y: 640 }, 'Shift');
  expect(await editor.frame('layer-4')).toMatchObject({ width: 80, height: 80 });
});
