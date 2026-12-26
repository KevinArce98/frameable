import { expect, shifted, test } from './editor';

test('a click with the draw tool places a shape and focuses it', async ({ editor, page }) => {
  await page.keyboard.press('d');
  await expect(editor.button('Draw a shape')).toHaveAttribute('aria-pressed', 'true');
  await editor.click({ x: 1100, y: 600 });
  await editor.expectSelection('layer-4');
  const placed = await editor.frame('layer-4');
  expect(placed).toMatchObject({ width: 160, height: 120 });
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await editor.frame('layer-4')).x).toBe(placed.x + 1);
  await expect(editor.button('Draw a shape')).toHaveAttribute('aria-pressed', 'false');
});

test('a slip of the pointer places a shape, and a thin drawing is dropped', async ({
  editor,
  page,
}) => {
  const layers = page.locator('.layer');
  await page.keyboard.press('d');
  await editor.drag({ x: 1000, y: 600 }, { x: 1200, y: 604 });
  await expect(layers).toHaveCount(3);
  await editor.drag({ x: 1100, y: 600 }, { x: 1105, y: 603 });
  await expect(layers).toHaveCount(4);
  expect(await editor.frame('layer-4')).toMatchObject({ width: 160, height: 120 });
});

test('the keyboard adds a shape in the middle of the view', async ({ editor, page }) => {
  await editor.button('Draw a shape').focus();
  await page.keyboard.press('Enter');
  await editor.expectSelection('layer-4');
  await expect(editor.layer('layer-4')).toBeFocused();
  await expect(editor.status).toHaveText('Shape added');
  const middle = await editor.centerOf(editor.surface);
  expect(await editor.centerOf(editor.layer('layer-4'))).toEqual(middle);
});

test('Escape leaves a tool', async ({ editor, page }) => {
  for (const [key, tool] of [
    ['d', 'Draw a shape'],
    ['h', 'Hand tool'],
  ] as const) {
    await page.keyboard.press(key);
    await expect(editor.button(tool)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(editor.button(tool)).toHaveAttribute('aria-pressed', 'false');
  }
});

test('duplicates and deletes the selection, and undoes both', async ({ editor, page }) => {
  await editor.selectAll();
  await page.keyboard.press('ControlOrMeta+d');
  await editor.expectSelection('layer-4', 'layer-5', 'layer-6');
  const { card } = await editor.frames();
  expect(await editor.frame('layer-4')).toEqual({ ...card, x: card.x + 24, y: card.y + 24 });
  await page.keyboard.press('Delete');
  await expect(page.locator('.layer')).toHaveCount(3);
  await expect(editor.status).toHaveText('Selection deleted');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.layer')).toHaveCount(6);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.layer')).toHaveCount(3);
});

test('a layer goes behind the others and its handles stay on top', async ({ editor, page }) => {
  const title = editor.layer('card').locator('.layer__title');
  const from = await editor.centerOf(title);
  await editor.drag(from, shifted(from, 130, 130));
  const corner = await editor.centerOf(editor.handle('se'));
  const topmost = () =>
    page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className ?? '', corner);
  expect(await topmost()).toContain('frameable-handle--se');
  await editor.button('Bring to front').click();
  const order = () =>
    page
      .locator('.layer')
      .evaluateAll(layers => layers.map(layer => layer.getAttribute('data-frameable-item')));
  expect(await order()).toEqual(['image', 'note', 'card']);
  await editor.button('Send to back').click();
  expect(await order()).toEqual(['card', 'image', 'note']);
  expect(await topmost()).toContain('frameable-handle--se');
});

test('a link opens the demo with its scenarios on', async ({ editor, page }) => {
  await page.goto('/?on=grid,board');
  await expect(editor.toggle('Snap to grid')).toBeChecked();
  await expect(page.getByRole('listitem', { name: 'Roadmap' })).toBeInViewport({ ratio: 0.99 });
  await editor.turnOn('Inertia');
  await expect(page).toHaveURL(/on=grid,inertia,board/);
  await page.goto('/');
  await expect(editor.toggle('Snap to layers')).toBeChecked();
});
