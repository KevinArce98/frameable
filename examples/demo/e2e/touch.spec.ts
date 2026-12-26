import type { Point } from 'frameable-core';
import { LAYERS, test as base, expect, shifted } from './editor';
import { Fingers } from './fingers';

const test = base.extend<{ fingers: Fingers }>({
  hasTouch: true,
  fingers: async ({ page }, provide) => {
    await provide(new Fingers(await page.context().newCDPSession(page)));
  },
});

const around = (middle: Point, radius: number, degrees = 0): [Point, Point] => {
  const angle = (degrees * Math.PI) / 180;
  const dx = radius * Math.cos(angle);
  const dy = radius * Math.sin(angle);
  return [shifted(middle, -dx, -dy), shifted(middle, dx, dy)];
};

test('a pinch scales and rotates the selected layer', async ({ editor, fingers }) => {
  const middle = shifted(await editor.centerOf(editor.layer('card')), 0, 25);
  await fingers.press(...around(middle, 60));
  await fingers.glideTo(...around(middle, 90));
  await expect.poll(async () => (await editor.frame('card')).width).toBeCloseTo(390, 0);
  await fingers.glideTo(...around(middle, 90, 45));
  await fingers.glideTo(...around(middle, 90, 90));
  await expect.poll(async () => (await editor.frame('card')).rotation).toBeCloseTo(90, 0);
  await fingers.lift();
  await expect(editor.active).toHaveCount(0);
  await expect(editor.log.first()).toContainText('pinchend');
});

test('a pinch snaps to other layers and is one step of undo', async ({ editor, fingers }) => {
  await editor.turnOn('Snap to layers');
  const before = await editor.frame('card');
  const middle = shifted(await editor.centerOf(editor.layer('card')), 0, 25);
  await fingers.press(...around(middle, 60));
  await fingers.glideTo(...around(shifted(middle, -46, 0), 60));
  await expect.poll(async () => (await editor.frame('card')).x).toBeCloseTo(48, 1);
  await expect(editor.guides).not.toHaveCount(0);
  await fingers.lift();
  await expect(editor.guides).toHaveCount(0);
  await editor.button('Undo').click();
  await expect.poll(() => editor.frame('card')).toEqual(before);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('Escape cancels a pinch', async ({ editor, fingers, page }) => {
  const before = await editor.frame('card');
  const middle = shifted(await editor.centerOf(editor.layer('card')), 0, 25);
  await fingers.press(...around(middle, 60));
  await fingers.glideTo(...around(middle, 90));
  await expect.poll(async () => (await editor.frame('card')).width).toBeGreaterThan(300);
  await page.keyboard.press('Escape');
  await expect.poll(() => editor.frame('card')).toEqual(before);
  await fingers.lift();
});

test('a second finger turns a drag into a pinch without a jump', async ({ editor, fingers }) => {
  const title = editor.layer('card').locator('.layer__title');
  const from = shifted(await editor.centerOf(title), -60, 0);
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 30, 20));
  await expect.poll(() => editor.frame('card')).toMatchObject({ x: 126, y: 116 });
  await fingers.press(shifted(from, 130, 20));
  await expect(editor.log.first()).toContainText('pinchstart');
  expect(await editor.frame('card')).toMatchObject({ x: 126, y: 116, width: 260 });
  await fingers.glideTo(shifted(from, 5, 20), shifted(from, 155, 20));
  await expect.poll(async () => (await editor.frame('card')).width).toBeCloseTo(390, 0);
  await fingers.lift();
  await expect(editor.active).toHaveCount(0);
});

test('a pinch on another layer selects it first', async ({ editor, fingers }) => {
  const middle = await editor.centerOf(editor.layer('image'));
  await fingers.press(...around(middle, 40));
  await editor.expectSelection('image');
  await fingers.glideTo(...around(middle, 60));
  await expect.poll(async () => (await editor.frame('image')).width).toBeCloseTo(330, 0);
  expect((await editor.frame('card')).width).toBe(260);
  await fingers.lift();
});

test('a pinch scales and rotates a whole group', async ({ editor, fingers }) => {
  await editor.selectAll();
  const before = await editor.frames();
  const change = async (compare: (id: (typeof LAYERS)[number]) => Promise<number>) => {
    const values = await Promise.all(LAYERS.map(compare));
    return values.map(value => Math.round(value * 10) / 10);
  };
  const middle = shifted(await editor.centerOf(editor.layer('card')), 0, 25);
  await fingers.press(...around(middle, 60));
  await fingers.glideTo(...around(middle, 48));
  await expect
    .poll(() => change(async id => (await editor.frame(id)).width / before[id].width))
    .toEqual([0.8, 0.8, 0.8]);
  await fingers.glideTo(...around(middle, 48, 30));
  await expect
    .poll(() => change(async id => (await editor.frame(id)).rotation - before[id].rotation))
    .toEqual([30, 30, 30]);
  await fingers.lift();
  await editor.expectSelection(...LAYERS);
});

test('a pinch stays inside the artboard', async ({ editor, fingers }) => {
  await editor.turnOn('Keep inside the artboard');
  const middle = shifted(await editor.centerOf(editor.layer('card')), 0, 25);
  await fingers.press(...around(middle, 40));
  await fingers.glideTo(shifted(middle, -200, 0), shifted(middle, 400, 0));
  await expect.poll(async () => (await editor.frame('card')).width).toBeGreaterThan(400);
  const { x, y, width, height } = await editor.frame('card');
  expect(x).toBeGreaterThanOrEqual(47.99);
  expect(y).toBeGreaterThanOrEqual(47.99);
  expect(x + width).toBeLessThanOrEqual(720.01);
  expect(y + height).toBeLessThanOrEqual(552.01);
  await fingers.lift();
});

test('one finger draws a marquee and a tap clears it', async ({ editor, fingers }) => {
  await fingers.press({ x: 340, y: 80 });
  await fingers.glideTo({ x: 1010, y: 500 });
  await editor.expectSelection(...LAYERS);
  await fingers.lift();
  await fingers.press({ x: 1150, y: 700 });
  await fingers.lift();
  await editor.expectSelection();
});

test('one finger pans with the hand tool, zooms with a second one and goes on', async ({
  editor,
  fingers,
}) => {
  await editor.button('Hand tool').click();
  const before = await editor.frames();
  const from = await editor.centerOf(editor.layer('image'));
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 60, 30));
  await expect.poll(() => editor.viewport()).toEqual({ zoom: 1, pan: { x: 60, y: 30 } });
  await fingers.press(shifted(from, 160, 30));
  await fingers.glideTo(shifted(from, 60, 30), shifted(from, 260, 30));
  await expect.poll(async () => (await editor.viewport()).zoom).toBeCloseTo(2, 1);
  const { zoom, pan } = await editor.viewport();
  await fingers.liftLast();
  await fingers.glideTo(shifted(from, 100, 50));
  await expect.poll(async () => Math.round((await editor.viewport()).pan.x - pan.x)).toBe(40);
  expect((await editor.viewport()).zoom).toBe(zoom);
  await fingers.lift();
  expect(await editor.frames()).toEqual(before);
  await editor.expectSelection('card');
});

test('two fingers pan and zoom the canvas when nothing is selected', async ({
  editor,
  fingers,
}) => {
  await editor.click({ x: 1150, y: 700 });
  await editor.expectSelection();
  const before = await editor.frames();
  const middle = { x: 1100, y: 600 };
  await fingers.press(...around(middle, 50));
  await fingers.glideTo(...around(middle, 100));
  await expect.poll(async () => (await editor.viewport()).zoom).toBeCloseTo(2, 1);
  const { pan } = await editor.viewport();
  await fingers.glideTo(...around(shifted(middle, -80, -40), 100));
  await expect
    .poll(async () => {
      const { pan: moved } = await editor.viewport();
      return [Math.round(moved.x - pan.x), Math.round(moved.y - pan.y)];
    })
    .toEqual([-80, -40]);
  await fingers.lift();
  expect(await editor.frames()).toEqual(before);
  await editor.expectSelection();
});

test('a second finger turns a marquee into a zoom and keeps the selection empty', async ({
  editor,
  fingers,
}) => {
  await editor.click({ x: 1150, y: 700 });
  await fingers.press({ x: 340, y: 80 });
  await fingers.glideTo({ x: 700, y: 400 });
  await expect(editor.page.locator('.marquee')).toBeVisible();
  await fingers.press({ x: 800, y: 400 });
  await expect(editor.page.locator('.marquee')).toHaveCount(0);
  await editor.expectSelection();
  await fingers.glideTo({ x: 700, y: 400 }, { x: 900, y: 400 });
  await expect.poll(async () => (await editor.viewport()).zoom).toBeCloseTo(2, 1);
  await fingers.lift();
  await editor.expectSelection();
});

test('a second finger turns the drag of a sortable card into a zoom', async ({
  editor,
  fingers,
}) => {
  await editor.turnOn('Sortable board');
  await editor.click({ x: 1150, y: 700 });
  await editor.expectSelection();
  const { zoom } = await editor.viewport();
  const card = editor.page.getByRole('listitem', { name: 'Write docs', exact: true });
  const from = await editor.centerOf(card);
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 0, 60));
  await expect(card).toHaveCSS('transition-duration', '0s');
  await fingers.press(shifted(from, 100, 60));
  await fingers.glideTo(shifted(from, 0, 60), shifted(from, 200, 60));
  await expect.poll(async () => (await editor.viewport()).zoom / zoom).toBeCloseTo(2, 1);
  await expect(editor.log.first()).toContainText('cancel');
  await fingers.lift();
  await expect(editor.log).toHaveCount(2);
});

test('a second finger turns the drag of a sortable card into a pinch of the selected layer', async ({
  editor,
  fingers,
}) => {
  await editor.turnOn('Sortable board');
  await editor.click(await editor.centerOf(editor.layer('image')));
  await editor.expectSelection('image');
  const { width } = await editor.frame('image');
  const card = editor.page.getByRole('listitem', { name: 'Write docs', exact: true });
  const from = await editor.centerOf(card);
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 0, 60));
  await expect(card).toHaveAttribute('data-frameable-sorting');
  await fingers.press(shifted(from, 100, 60));
  await expect(card).not.toHaveAttribute('data-frameable-sorting');
  await expect(editor.log.nth(0)).toContainText(/sort\s*cancel/);
  await fingers.glideTo(shifted(from, 0, 60), shifted(from, 200, 60));
  await expect(editor.log.nth(0)).toContainText(/pinch\s*start/);
  await expect.poll(async () => (await editor.frame('image')).width / width).toBeCloseTo(2, 1);
  await fingers.lift();
  await expect(editor.log.first()).toContainText(/pinch\s*end/);
  await expect.poll(() => editor.centerOf(card)).toEqual(from);
});

test('a second finger turns a slant into a pinch without a jump', async ({ editor, fingers }) => {
  await editor.turnOn('Skew and warp');
  const from = await editor.centerOf(editor.page.locator('.frameable-skew--s'));
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 60, 0));
  const slant = '17.5';
  await expect(editor.field('skewX')).toHaveValue(slant);
  const { width } = await editor.frame('card');
  await fingers.press(shifted(from, 160, 0));
  await expect(editor.log.nth(0)).toContainText(/pinch\s*start/);
  await expect(editor.log.nth(1)).toContainText(/skew\s*cancel/);
  await expect(editor.field('skewX')).toHaveValue(slant);
  await fingers.glideTo(shifted(from, 60, 0), shifted(from, 210, 0));
  await expect.poll(async () => (await editor.frame('card')).width / width).toBeCloseTo(1.5, 1);
  await fingers.lift();
  await expect(editor.log.first()).toContainText(/pinch\s*end/);
  await expect(editor.field('skewX')).toHaveValue(slant);
});

test('a second finger turns the drag of a corner into a pinch', async ({ editor, fingers }) => {
  await editor.turnOn('Skew and warp');
  const corner = editor.page.getByRole('group', { name: 'Bottom right corner' });
  const { width } = await editor.frame('card');
  const from = await editor.centerOf(corner);
  await fingers.press(from);
  await fingers.glideTo(shifted(from, 40, 20));
  await expect.poll(() => editor.centerOf(corner)).toEqual(shifted(from, 40, 20));
  await fingers.press(shifted(from, 140, 20));
  await expect(editor.log.nth(0)).toContainText(/warp\s*cancel/);
  await expect.poll(() => editor.centerOf(corner)).toEqual(from);
  await fingers.glideTo(shifted(from, 40, 20), shifted(from, 190, 20));
  await expect(editor.log.nth(0)).toContainText(/pinch\s*start/);
  await expect.poll(async () => (await editor.frame('card')).width / width).toBeCloseTo(1.5, 1);
  await fingers.lift();
  await expect(editor.log).toHaveCount(4);
  await expect(editor.log.first()).toContainText(/pinch\s*end/);
  await expect(editor.page.getByRole('button', { name: 'Reset the shape' })).toBeDisabled();
});
