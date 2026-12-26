import { LAYERS, expect, shifted, test as base } from './editor';
import { Fingers } from './fingers';

const test = base.extend<{ fingers: Fingers }>({
  fingers: async ({ page, context }, provide) => {
    await provide(await Fingers.on(page, context));
  },
});

const near = (value: number) => expect.closeTo(value, 0) as unknown as number;

test('the editor fits on a phone', async ({ editor, page }) => {
  const { content, screen } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    screen: window.innerWidth,
  }));
  expect(content).toBe(screen);
  for (const id of LAYERS) await expect(editor.layer(id)).toBeInViewport({ ratio: 1 });
  await expect(editor.button('Hand tool')).toBeInViewport({ ratio: 1 });
});

test('one finger moves a layer and resizes it from beside a corner', async ({
  editor,
  fingers,
}) => {
  const { zoom } = await editor.viewport();
  const before = await editor.frame('card');
  const title = await editor.centerOf(editor.layer('card').locator('.layer__title'));
  await fingers.press(title);
  await fingers.glideTo(shifted(title, 20, 15));
  await fingers.lift();
  const place = { x: near(before.x + 20 / zoom), y: near(before.y + 15 / zoom) };
  await expect.poll(() => editor.frame('card')).toMatchObject(place);

  const corner = await editor.centerOf(editor.handle('se'));
  const besideCorner = shifted(corner, 8, 8);
  await fingers.press(besideCorner);
  await fingers.glideTo(shifted(besideCorner, -30, -20));
  await fingers.lift();
  await expect
    .poll(() => editor.frame('card'))
    .toMatchObject({
      ...place,
      width: near(before.width - 30 / zoom),
      height: near(before.height - 20 / zoom),
    });
});

test('two fingers scale the selected layer, and the canvas anywhere else', async ({
  editor,
  fingers,
}) => {
  const { width } = await editor.frame('card');
  const middle = await editor.centerOf(editor.layer('card'));
  await fingers.press(shifted(middle, -50, 0), shifted(middle, 50, 0));
  await fingers.glideTo(shifted(middle, -25, 0), shifted(middle, 25, 0));
  await fingers.lift();
  await expect.poll(async () => (await editor.frame('card')).width).toBeCloseTo(width / 2, 0);

  const canvas = await editor.surface.boundingBox();
  if (!canvas) throw new Error('The canvas is not visible');
  const free = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height - 60 };
  const { zoom } = await editor.viewport();
  await fingers.press(shifted(free, -40, 0), shifted(free, 40, 0));
  await fingers.glideTo(shifted(free, -80, 0), shifted(free, 80, 0));
  await fingers.lift();
  await expect.poll(async () => (await editor.viewport()).zoom / zoom).toBeCloseTo(2, 1);
  expect((await editor.frame('card')).width).toBeCloseTo(width / 2, 0);
});
