import type { Point } from 'frameable-core';
import { expect, shifted, test } from './editor';
import type { Editor } from './editor';

const corner = (editor: Editor, name: string) =>
  editor.page.getByRole('group', { name: `${name} corner` });

function expectClose(actual: Point, expected: Point) {
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(1);
}

async function renderedCorner(editor: Editor, at: 'nw' | 'ne' | 'se' | 'sw'): Promise<Point> {
  return editor.layer('card').evaluate((element, name) => {
    const probe = document.createElement('i');
    probe.style.cssText = `position:absolute;width:0;height:0;margin:-1px;${
      name.includes('n') ? 'top:0' : 'top:calc(100% + 2px)'
    };${name.includes('w') ? 'left:0' : 'left:calc(100% + 2px)'}`;
    element.append(probe);
    const { x, y } = probe.getBoundingClientRect();
    probe.remove();
    return { x, y };
  }, at);
}

test.beforeEach(async ({ editor }) => {
  await editor.turnOn('Skew and warp');
});

test('an edge slants the layer and the other edge stays', async ({ editor }) => {
  const before = await renderedCorner(editor, 'sw');
  const top = await editor.centerOf(editor.page.locator('.frameable-skew--n'));
  await editor.drag(top, shifted(top, -60, 0));
  const slant = Number(await editor.field('skewX').inputValue());
  expect(slant).toBeCloseTo((Math.atan(60 / 190) * 180) / Math.PI, 0);
  expectClose(await renderedCorner(editor, 'sw'), before);
  await expect(editor.log.first()).toContainText('skew');
  await expect(editor.status).toContainText('Skewed to x 18, y 0 degrees');
});

test('the fields slant the layer in one transaction from code', async ({ editor }) => {
  await editor.setField('skewX', 20);
  await expect(editor.log).toHaveCount(2);
  await expect(editor.log.first()).toContainText('skew');
  await expect(editor.log.first()).toContainText('programmatic');
});

test('a slanted layer flips past the opposite edge and keeps its slant', async ({ editor }) => {
  await editor.setField('skewX', 20);
  await editor.toggle('Skew and warp').uncheck({ force: true });
  await editor.turnOn('Flip past the opposite edge');
  const east = await renderedCorner(editor, 'ne');
  const west = await renderedCorner(editor, 'nw');
  const handle = await editor.centerOf(editor.layer('card').locator('.handle').nth(3));
  await editor.drag(handle, shifted(handle, west.x - east.x - 60, 0));
  const { width } = await editor.frame('card');
  expect(Math.abs(width - 60)).toBeLessThanOrEqual(1);
  expectClose(await renderedCorner(editor, 'ne'), west);
  await expect(editor.layer('card')).toHaveCSS('transform', /^matrix\(1, 0, 0\.36/);
  await expect(editor.layer('card').locator('.layer__body')).toHaveCSS(
    'transform',
    'matrix(-1, 0, 0, 1, 0, 0)'
  );
});

test('Shift slants in steps of 15 degrees', async ({ editor, page }) => {
  const right = await editor.centerOf(editor.page.locator('.frameable-skew--e'));
  await page.keyboard.down('Shift');
  await editor.drag(right, shifted(right, 0, 64));
  await page.keyboard.up('Shift');
  await expect(editor.field('skewY')).toHaveValue('15');
});

test('a corner follows the pointer on a rotated and slanted layer under zoom', async ({
  editor,
}) => {
  await editor.setField('rotation', 20);
  await editor.setField('skewX', 15);
  await editor.button('Zoom in').click();
  const before = await editor.frame('card');
  const from = await editor.centerOf(corner(editor, 'Bottom right'));
  const to = shifted(from, 50, 30);
  await editor.drag(from, to);
  expectClose(await editor.centerOf(corner(editor, 'Bottom right')), to);
  expectClose(await renderedCorner(editor, 'se'), to);
  expect(await editor.frame('card')).toEqual(before);
  await expect(editor.log.first()).toContainText('warp');
});

test('a warped layer keeps its shape when it moves', async ({ editor }) => {
  const from = await editor.centerOf(corner(editor, 'Top right'));
  await editor.drag(from, shifted(from, -40, 30));
  const corners = () =>
    Promise.all((['nw', 'ne', 'se', 'sw'] as const).map(name => renderedCorner(editor, name)));
  const before = await corners();
  const { x, y } = await editor.centerOf(editor.layer('card'));
  await editor.drag({ x: x - 60, y: y + 40 }, { x: x - 30, y: y + 90 });
  const after = await corners();
  after.forEach((point, index) =>
    expectClose(point, shifted(before[index] ?? { x: NaN, y: NaN }, 30, 50))
  );
});

test('arrow keys move a corner and the reset button removes the shape', async ({
  editor,
  page,
}) => {
  const from = await editor.centerOf(corner(editor, 'Top left'));
  await corner(editor, 'Top left').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowUp');
  expectClose(await renderedCorner(editor, 'nw'), shifted(from, -10, -10));
  await editor.button('Reset the shape').click();
  expectClose(await renderedCorner(editor, 'nw'), from);
  await expect(editor.button('Reset the shape')).toBeDisabled();
});
