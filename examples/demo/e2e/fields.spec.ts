import { expect, test } from './editor';

test('fields accept values typed key by key', async ({ editor }) => {
  for (const [name, text] of [
    ['width', '120'],
    ['height', '300'],
    ['x', '-20'],
    ['rotation', '12.5'],
  ] as const) {
    await editor.field(name).selectText();
    await editor.field(name).pressSequentially(text);
    await expect(editor.field(name)).toHaveValue(text);
    await expect.poll(async () => (await editor.frame('card'))[name]).toBe(Number(text));
  }
});

test('a size below the minimum settles on Enter or when the field loses focus', async ({
  editor,
}) => {
  await editor.field('width').selectText();
  await editor.field('width').pressSequentially('20');
  await expect(editor.field('width')).toHaveValue('20');
  expect((await editor.frame('card')).width).toBe(260);
  await editor.field('width').press('Enter');
  await expect.poll(async () => (await editor.frame('card')).width).toBe(48);
  await editor.field('height').selectText();
  await editor.field('height').pressSequentially('9');
  await editor.field('height').blur();
  await expect(editor.field('height')).toHaveValue('48');
});

test('an empty field keeps the frame', async ({ editor }) => {
  await editor.field('y').clear();
  await editor.field('y').blur();
  await expect(editor.field('y')).toHaveValue('96');
  expect((await editor.frame('card')).y).toBe(96);
});

test('a pending value never reaches another layer', async ({ editor }) => {
  const before = await editor.frames();
  await editor.field('width').selectText();
  await editor.field('width').pressSequentially('30');
  await editor.clickLayer('image');
  await expect(editor.field('width')).toHaveValue('220');
  expect(await editor.frames()).toEqual(before);
});

test('fields and alignment report programmatic transactions', async ({ editor }) => {
  await editor.setField('x', 120);
  await expect(editor.log.first()).toHaveText('moveendprogrammatic');
  await editor.setField('width', 200);
  await expect(editor.log.first()).toHaveText('resizeendprogrammatic');
  await editor.clickLayer('image', 'Shift');
  await editor.button('Align left').click();
  await expect(editor.log.first()).toHaveText('moveendprogrammatic');
});
