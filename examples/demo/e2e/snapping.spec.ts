import { expect, shifted, test } from './editor';

test('snaps to equal gaps and labels them', async ({ editor }) => {
  await editor.turnOn('Snap to layers');
  await editor.clickLayer('image');
  await editor.setField('rotation', 0);
  await editor.setField('x', 400);
  await editor.setField('y', 110);
  await editor.setField('width', 120);
  await editor.setField('height', 150);
  await editor.clickLayer('note');
  await editor.setField('rotation', 0);
  await editor.setField('width', 120);
  await editor.setField('height', 120);
  await editor.setField('x', 540);
  await editor.setField('y', 400);
  const from = await editor.centerOf(editor.layer('note'));
  await editor.press(from);
  await editor.moveTo(shifted(from, 26, -270));
  await expect(editor.page.locator('.frameable-guide[data-frameable-gap="44"]')).toHaveCount(2);
  expect((await editor.frame('note')).x).toBe(564);
  await editor.release();
  await expect(editor.guides).toHaveCount(0);
});

test('snaps to the corner of the artboard', async ({ editor }) => {
  await editor.turnOn('Snap to layers');
  const from = shifted(await editor.centerOf(editor.layer('card')), 100, 40);
  await editor.drag(from, shifted(from, -45, -46));
  expect(await editor.frame('card')).toMatchObject({ x: 48, y: 48 });
});

test('keeps a layer and a group inside the artboard', async ({ editor }) => {
  await editor.turnOn('Keep inside the artboard');
  const from = shifted(await editor.centerOf(editor.layer('card')), 100, 40);
  await editor.drag(from, shifted(from, -90, -90));
  expect(await editor.frame('card')).toMatchObject({ x: 48, y: 48 });
  await editor.clickLayer('image', 'Shift');
  const image = await editor.centerOf(editor.layer('image'));
  await editor.drag(image, shifted(image, 250, 250));
  const corner = await editor.outline.evaluate(({ style }: HTMLElement) => ({
    right: parseFloat(style.left) + parseFloat(style.width),
    bottom: parseFloat(style.top) + parseFloat(style.height),
  }));
  expect(corner.right).toBeCloseTo(720);
  expect(corner.bottom).toBeCloseTo(552);
});
