import type { Editor } from './editor';
import { LAYERS, expect, test } from './editor';

type Box = { left: number; top: number; right: number; bottom: number };

async function boxesOf(editor: Editor): Promise<Box[]> {
  const boxes = await Promise.all(LAYERS.map(id => editor.layer(id).boundingBox()));
  return boxes.map(box => {
    if (!box) throw new Error('A layer is not visible');
    return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
  });
}

const alignments: [string, (box: Box) => number][] = [
  ['Align left', box => box.left],
  ['Align horizontal centers', box => (box.left + box.right) / 2],
  ['Align right', box => box.right],
  ['Align top', box => box.top],
  ['Align vertical centers', box => (box.top + box.bottom) / 2],
  ['Align bottom', box => box.bottom],
];

for (const [label, edge] of alignments) {
  test(label, async ({ editor }) => {
    await editor.selectAll();
    await editor.button(label).click();
    await expect(editor.status).toHaveText('Layers aligned');
    const edges = (await boxesOf(editor)).map(edge);
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(0.1);
  });
}

for (const [label, start, end] of [
  ['Distribute horizontally', 'left', 'right'],
  ['Distribute vertically', 'top', 'bottom'],
] as const) {
  test(label, async ({ editor }) => {
    await editor.clickLayer('image', 'Shift');
    await expect(editor.button(label)).toBeDisabled();
    await editor.clickLayer('note', 'Shift');
    await editor.button(label).click();
    await expect(editor.status).toHaveText('Layers distributed');
    const [first, second, third] = (await boxesOf(editor)).sort((a, b) => a[start] - b[start]);
    if (!first || !second || !third) throw new Error('Three layers are needed');
    expect(Math.abs(second[start] - first[end] - (third[start] - second[end]))).toBeLessThan(0.1);
  });
}
