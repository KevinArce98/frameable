import type { Point } from 'frameable-core';
import { fromViewport, screenToSurface } from 'frameable-core';
import type { Editor } from './editor';
import { LAYERS, expect, shifted, test } from './editor';

async function contentAt(editor: Editor, { x, y }: Point): Promise<Point> {
  const box = await editor.surface.boundingBox();
  if (!box) throw new Error('The surface is not visible');
  return screenToSurface({ x: x - box.x, y: y - box.y }, fromViewport(await editor.viewport()));
}

const panX = async (editor: Editor) => (await editor.viewport()).pan.x;

test('the wheel pans', async ({ editor, page }) => {
  await page.mouse.move(700, 500);
  await page.mouse.wheel(30, 20);
  await expect.poll(() => editor.viewport()).toEqual({ zoom: 1, pan: { x: -30, y: -20 } });
});

test('ctrl and the wheel zoom around the pointer', async ({ editor, page }) => {
  const pointer = { x: 900, y: 300 };
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.wheel(50, 30);
  await expect.poll(() => panX(editor)).toBe(-50);
  const before = await contentAt(editor, pointer);
  await page.keyboard.down('Control');
  for (let i = 0; i < 3; i += 1) await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await editor.viewport()).zoom).toBeCloseTo(Math.exp(0.6));
  const after = await contentAt(editor, pointer);
  expect(after.x).toBeCloseTo(before.x, 1);
  expect(after.y).toBeCloseTo(before.y, 1);
});

test('the wheel follows the screen inside a parent with CSS zoom', async ({ editor, page }) => {
  await editor.turnOn('CSS zoom on the parent');
  const { x, y } = await editor.centerOf(editor.surface);
  await page.mouse.move(x, y);
  await page.mouse.wheel(60, 30);
  await expect.poll(async () => Math.round(await panX(editor))).toBe(-100);
  expect((await editor.viewport()).pan.y).toBeCloseTo(-50);
});

test('the middle button pans over a layer without moving it', async ({ editor }) => {
  const before = await editor.frames();
  const from = await editor.centerOf(editor.layer('image'));
  await editor.press(from, 'middle');
  await editor.moveTo(shifted(from, 120, -40));
  await expect(editor.layer('image')).toHaveCSS('cursor', 'grabbing');
  await editor.release('middle');
  expect(await editor.viewport()).toEqual({ zoom: 1, pan: { x: 120, y: -40 } });
  expect(await editor.frames()).toEqual(before);
  await editor.expectSelection('card');
  await expect(editor.layer('image')).toHaveCSS('cursor', 'grab');
});

test('space and drag pan without touching the focused toggle', async ({ editor, page }) => {
  await editor.turnOn('Snap to grid');
  await editor.toggle('Snap to grid').focus();
  const before = await editor.frames();
  const from = await editor.centerOf(editor.layer('image'));
  await page.mouse.move(from.x, from.y);
  await page.keyboard.down('Space');
  await editor.press(from);
  await editor.moveTo(shifted(from, -70, 25));
  await editor.release();
  await page.keyboard.up('Space');
  expect(await editor.viewport()).toEqual({ zoom: 1, pan: { x: -70, y: 25 } });
  expect(await editor.frames()).toEqual(before);
  await editor.expectSelection('card');
  await expect(editor.toggle('Snap to grid')).toBeChecked();
  await page.keyboard.press('Space');
  await expect(editor.toggle('Snap to grid')).not.toBeChecked();
});

test('space is a character in the input of a layer', async ({ editor }) => {
  const { page } = editor;
  const input = page.getByLabel('Example input inside a frame');
  await input.click();
  await page.keyboard.type('a b');
  await expect(input).toHaveValue('a b');
});

test('a layer held at the edge pans the canvas and stays under the pointer', async ({ editor }) => {
  const before = await editor.frame('image');
  const from = await editor.centerOf(editor.layer('image'));
  const grabbed = await contentAt(editor, from);
  const edge = { x: 1278, y: from.y };
  await editor.press(from);
  await editor.moveTo(edge);
  await expect.poll(() => panX(editor)).toBeLessThan(-200);
  await editor.moveTo({ x: 1100, y: from.y });
  await expect
    .poll(async () => {
      const under = await contentAt(editor, { x: 1100, y: from.y });
      const frame = await editor.frame('image');
      return Math.abs(frame.x - before.x - (under.x - grabbed.x));
    })
    .toBeLessThan(0.1);
  const settled = await panX(editor);
  await editor.release();
  expect(await panX(editor)).toBe(settled);
  expect((await editor.frame('image')).y).toBeCloseTo(before.y);
});

test('a marquee reaches layers outside the view', async ({ editor, page }) => {
  await page.mouse.move(700, 500);
  await page.mouse.wheel(-560, 0);
  await expect.poll(() => panX(editor)).toBe(560);
  await editor.click({ x: 400, y: 700 });
  await editor.expectSelection();
  await editor.press({ x: 500, y: 90 });
  await editor.moveTo({ x: 1279, y: 700 });
  await expect.poll(() => editor.selection()).toEqual([...LAYERS]);
  expect(await panX(editor)).toBeLessThan(560);
  await editor.release();
  await editor.expectSelection(...LAYERS);
});

test('zoom to fit shows every layer or fills the view with the selection', async ({
  editor,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await editor.click({ x: 900, y: 700 });
  await editor.expectSelection();
  await editor.button('Zoom to fit').click();
  await expect(editor.status).toHaveText('Zoomed to every layer');
  await expect.poll(async () => (await editor.viewport()).zoom).toBeGreaterThan(1.2);
  const surface = await editor.surface.boundingBox();
  for (const id of LAYERS) {
    const box = await editor.layer(id).boundingBox();
    if (!box || !surface) throw new Error('Nothing to compare');
    expect(box.x).toBeGreaterThanOrEqual(surface.x);
    expect(box.y).toBeGreaterThanOrEqual(surface.y);
    expect(box.x + box.width).toBeLessThanOrEqual(surface.x + surface.width);
    expect(box.y + box.height).toBeLessThanOrEqual(surface.y + surface.height);
  }
  await editor.clickLayer('card');
  await editor.button('Zoom to fit').click();
  await expect(editor.status).toHaveText('Zoomed to the selection');
  const middle = await editor.centerOf(editor.surface);
  await expect.poll(() => editor.centerOf(editor.layer('card'))).toEqual(middle);
  await editor.button('Reset zoom and pan').click();
  await expect.poll(() => editor.viewport()).toEqual({ zoom: 1, pan: { x: 0, y: 0 } });
});

test('zoom to fit is animated', async ({ editor, page }) => {
  const zooms = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const content = document.querySelector('.viewport') as HTMLElement;
    new MutationObserver(() => seen.push(content.style.transform)).observe(content, {
      attributeFilter: ['style'],
    });
    return seen;
  });
  await editor.button('Zoom to fit').click();
  const middle = await editor.centerOf(editor.surface);
  await expect.poll(() => editor.centerOf(editor.layer('card'))).toEqual(middle);
  expect(await zooms.evaluate(seen => seen.length)).toBeGreaterThan(3);
});

test('the keyboard zooms the canvas only while the focus is inside', async ({ editor, page }) => {
  await editor.click({ x: 900, y: 700 });
  const middle = await editor.centerOf(editor.surface);
  const before = await contentAt(editor, middle);
  await page.keyboard.press('ControlOrMeta+=');
  await expect.poll(async () => (await editor.viewport()).zoom).toBe(1.25);
  const after = await contentAt(editor, middle);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);
  await page.keyboard.press('ControlOrMeta+-');
  await page.keyboard.press('ControlOrMeta+-');
  await expect.poll(async () => (await editor.viewport()).zoom).toBeCloseTo(0.8);
  await page.keyboard.press('ControlOrMeta+0');
  await expect.poll(async () => (await editor.viewport()).zoom).toBe(1);
});

test('the hand tool pans over a layer and leaves the selection alone', async ({ editor }) => {
  await editor.button('Hand tool').click();
  const image = editor.layer('image');
  await expect(image).toHaveCSS('cursor', 'grab');
  const before = await editor.frames();
  const from = await editor.centerOf(image);
  await editor.press(from);
  await editor.moveTo(shifted(from, 80, -30));
  await expect(image).toHaveCSS('cursor', 'grabbing');
  await editor.release();
  expect(await editor.viewport()).toEqual({ zoom: 1, pan: { x: 80, y: -30 } });
  expect(await editor.frames()).toEqual(before);
  await editor.expectSelection('card');
  await editor.button('Hand tool').click();
  await editor.click(shifted(from, 80, -30));
  await editor.expectSelection('image');
});
