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

test('marks the layer that it snaps to, and only while it does', async ({ editor, page }) => {
  await editor.turnOn('Snap to layers');
  await editor.clickLayer('note');
  await editor.setField('rotation', 0);
  const [card, note] = [await editor.frame('card'), await editor.frame('note')];
  const matched = page.locator('.layer[data-matched="true"]');
  const from = await editor.centerOf(editor.layer('note'));
  await editor.press(from);
  await editor.moveTo(shifted(from, card.x - note.x + 2, 0));
  await expect.poll(async () => (await editor.frame('note')).x).toBe(card.x);
  await expect(matched).toHaveCount(1);
  await expect(matched).toHaveAttribute('data-frameable-item', 'card');
  await editor.release();
  await expect(matched).toHaveCount(0);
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

test('holding Control turns snapping off until it is released', async ({ editor, page }) => {
  await editor.turnOn('Snap to grid');
  const from = shifted(await editor.centerOf(editor.layer('card')), 100, 40);
  const x = expect.poll(async () => (await editor.frame('card')).x);
  await editor.press(from);
  await editor.moveTo(shifted(from, 27, 0));
  await x.toBe(120);
  await page.keyboard.down('Control');
  await expect.poll(async () => (await editor.frame('card')).x).toBe(123);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await editor.frame('card')).x).toBe(120);
  await editor.release();
});

test('snaps to the lines placed by the user', async ({ editor }) => {
  await editor.turnOn('Snap to guide lines');
  const from = shifted(await editor.centerOf(editor.layer('card')), 100, 40);
  await editor.press(from);
  await editor.moveTo(shifted(from, 26, 36));
  await expect(editor.guides).toHaveCount(2);
  await editor.release();
  expect(await editor.frame('card')).toMatchObject({ x: 124, y: 130 });
});

test('snaps a rotation to the angle of another layer', async ({ editor }) => {
  await editor.turnOn('Snap to layers');
  const middle = await editor.centerOf(editor.layer('card'));
  const radius = 125;
  const at = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    return shifted(middle, radius * Math.sin(angle), -radius * Math.cos(angle));
  };
  await editor.drag(at(0), at(10.5));
  expect((await editor.frame('card')).rotation).toBeCloseTo(12);
});

test('snaps to the size of another layer and measures both', async ({ editor }) => {
  await editor.turnOn('Snap to layers');
  await editor.clickLayer('image');
  await editor.setField('rotation', 0);
  await editor.setField('width', 200);
  await editor.clickLayer('card');
  await editor.setField('y', 60);
  const edge = await editor.layer('card').boundingBox();
  if (!edge) throw new Error('The card is not visible');
  const from = { x: Math.round(edge.x + edge.width), y: Math.round(edge.y + edge.height / 2) };
  await editor.press(from);
  await editor.moveTo(shifted(from, -57, 0));
  await expect(editor.page.locator('.frameable-guide[data-frameable-size="200"]')).toHaveCount(2);
  await editor.release();
  expect((await editor.frame('card')).width).toBe(200);
});

test('keeps layers apart and lets one cross to the other side', async ({ editor }) => {
  await editor.clickLayer('image');
  await editor.setField('rotation', 0);
  await editor.setField('y', 96);
  await editor.turnOn('Keep layers apart');
  const x = expect.poll(async () => (await editor.frame('card')).x);
  const from = shifted(await editor.centerOf(editor.layer('card')), 100, 40);
  await editor.press(from);
  await editor.moveTo(shifted(from, 200, 0));
  await x.toBe(180);
  await editor.moveTo(shifted(from, 400, 0));
  await x.toBe(660);
  await editor.release();
  expect(await editor.frame('card')).toMatchObject({ x: 660, y: 96, width: 260 });
});
