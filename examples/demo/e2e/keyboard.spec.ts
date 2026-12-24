import { expect, test } from './editor';

test('arrows nudge a layer', async ({ editor, page }) => {
  await editor.clickLayer('image');
  const before = await editor.frame('image');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await expect
    .poll(() => editor.frame('image'))
    .toEqual({ ...before, x: before.x + 1, y: before.y + 10 });
});

test('Enter starts and confirms a move, Escape cancels it', async ({ editor, page }) => {
  await editor.clickLayer('image');
  const { x } = await editor.frame('image');
  const position = expect.poll(async () => (await editor.frame('image')).x);
  await page.keyboard.press('Enter');
  await expect(editor.status).toContainText('Moving. Use the arrow keys');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await position.toBe(x - 20);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await editor.frame('image')).x).toBe(x);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(editor.active).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect((await editor.frame('image')).x).toBe(x - 10);
});

test('arrows and Enter move the whole selection', async ({ editor, page }) => {
  await editor.clickLayer('image', 'Shift');
  const before = await editor.frames();
  const moved = async () => {
    const { card, image, note } = await editor.frames();
    return [card.x - before.card.x, image.x - before.image.x, note.x - before.note.x].map(
      Math.round
    );
  };
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(moved).toEqual([10, 10, 0]);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(moved).toEqual([30, 30, 0]);
  await page.keyboard.press('Escape');
  await expect.poll(moved).toEqual([10, 10, 0]);
});

test('adding a layer ends a live keyboard move', async ({ editor, page }) => {
  await editor.clickLayer('image');
  const { x } = await editor.frame('image');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await editor.clickLayer('note', 'Shift');
  await expect(editor.active).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect((await editor.frame('image')).x).toBe(x + 10);
});

test('Space selects the focused layer and Shift adds to the selection', async ({
  editor,
  page,
}) => {
  await editor.layer('note').focus();
  await page.keyboard.press('Space');
  await editor.expectSelection('note');
  await expect(editor.status).toHaveText('1 selected');
  await editor.layer('image').focus();
  await page.keyboard.press('Shift+Space');
  await editor.expectSelection('image', 'note');
  await page.keyboard.press('Shift+Space');
  await editor.expectSelection('note');
});

test('selects everything from the canvas and clears it with Escape', async ({ editor, page }) => {
  await editor.click({ x: 900, y: 700 });
  await editor.expectSelection();
  await page.keyboard.press('ControlOrMeta+a');
  await editor.expectSelection('card', 'image', 'note');
  await page.keyboard.press('Escape');
  await editor.expectSelection();
  await expect(editor.status).toHaveText('Selection cleared');
});

test('Escape cancels a move before it clears the selection', async ({ editor, page }) => {
  await editor.clickLayer('image');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await editor.expectSelection('image');
  await page.keyboard.press('Escape');
  await editor.expectSelection();
});
