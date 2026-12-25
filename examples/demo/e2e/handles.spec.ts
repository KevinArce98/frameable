import { expect, test } from './editor';

test('the handles of the outline take the pointer around their dot', async ({ editor, page }) => {
  await editor.clickLayer('image', 'Shift');
  const handle = page.locator('.frameable-handle--se');
  const box = await handle.boundingBox();
  if (!box) throw new Error('The handle is not visible');
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const isHandleAt = (offset: number) =>
    page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.classList.contains('frameable-handle--se') ?? false,
      { x: middle.x + offset, y: middle.y + offset }
    );
  expect(await isHandleAt(0)).toBe(true);
  expect(await isHandleAt(11)).toBe(true);
  expect(await isHandleAt(14)).toBe(false);
});
