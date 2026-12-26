import { expect, shifted, test } from './editor';
import type { Editor } from './editor';

const FRAME = 16;

async function fling(editor: Editor) {
  const { clock, mouse } = editor.page;
  await clock.install({ time: 0 });
  await clock.pauseAt(1000);
  const from = await editor.centerOf(editor.layer('note'));
  await editor.press(from);
  for (const distance of [40, 80, 120, 160]) {
    const to = shifted(from, distance, 0);
    await mouse.move(to.x, to.y);
    await clock.runFor(FRAME);
  }
  await editor.release();
}

const untilItRests = (editor: Editor) => editor.page.clock.runFor(3000);

const xOf = async (editor: Editor) => (await editor.frame('note')).x;

test('a thrown layer keeps going, stops at the artboard and is one transaction', async ({
  editor,
}) => {
  await editor.turnOn('Inertia');
  await editor.turnOn('Keep inside the artboard');
  const before = await xOf(editor);
  await fling(editor);
  await untilItRests(editor);
  await expect(editor.active).toHaveCount(0);
  expect(await xOf(editor)).toBeGreaterThan(before + 170);
  const right = await editor.layer('note').evaluate(element => {
    const artboard = document.querySelector('.artboard') as Element;
    return artboard.getBoundingClientRect().right - element.getBoundingClientRect().right;
  });
  expect(right).toBeGreaterThan(-1);
  await expect(editor.log).toHaveCount(2);
  await expect(editor.log.first()).toContainText('end');
});

test('a layer stays at the release without inertia', async ({ editor }) => {
  const before = await xOf(editor);
  await fling(editor);
  await untilItRests(editor);
  await expect(editor.active).toHaveCount(0);
  expect(await xOf(editor)).toBeCloseTo(before + 160, 1);
});

test('Escape takes a gliding layer back', async ({ editor, page }) => {
  await editor.turnOn('Inertia');
  const before = await xOf(editor);
  await fling(editor);
  await editor.page.clock.runFor(4 * FRAME);
  expect(await xOf(editor)).toBeGreaterThan(before + 170);
  await page.keyboard.press('Escape');
  await expect(editor.active).toHaveCount(0);
  await expect(editor.log.first()).toContainText('cancel');
  expect(await xOf(editor)).toBe(before);
  await editor.expectSelection('note');
});

test('a layer does not glide with reduced motion', async ({ editor, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await editor.turnOn('Inertia');
  const before = await xOf(editor);
  await fling(editor);
  await untilItRests(editor);
  await expect(editor.active).toHaveCount(0);
  expect(await xOf(editor)).toBeCloseTo(before + 160, 1);
});

test('a copy thrown with Alt leaves one layer behind', async ({ editor, page }) => {
  await editor.turnOn('Inertia');
  const before = await xOf(editor);
  await page.keyboard.down('Alt');
  await fling(editor);
  await page.keyboard.up('Alt');
  await untilItRests(editor);
  await expect(editor.active).toHaveCount(0);
  await expect(page.locator('.layer')).toHaveCount(4);
  expect((await editor.frame('layer-4')).x).toBe(before);
  expect(await xOf(editor)).toBeGreaterThan(before + 170);
});
