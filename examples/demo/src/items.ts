import type { Frame, SnapLine, Warp } from 'frameable-core';

export type Item = {
  id: string;
  kind: 'card' | 'image' | 'note' | 'shape';
  name: string;
  frame: Frame;
  warp?: Warp;
};

export const MIN_SIZE = 48;

export const EMPTY_FRAME: Frame = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };

export const ARTBOARD: Frame = { x: 48, y: 48, width: 672, height: 504, rotation: 0 };

export const GUIDE_LINES: SnapLine[] = [
  { axis: 'x', position: 384 },
  { axis: 'y', position: 320 },
];

export const initialItems: Item[] = [
  {
    id: 'card',
    kind: 'card',
    name: 'Pricing card',
    frame: { x: 96, y: 96, width: 260, height: 190, rotation: 0 },
  },
  {
    id: 'image',
    kind: 'image',
    name: 'Cover image',
    frame: { x: 440, y: 150, width: 220, height: 220, rotation: 12 },
  },
  {
    id: 'note',
    kind: 'note',
    name: 'Sticky note',
    frame: { x: 200, y: 360, width: 240, height: 130, rotation: -6 },
  },
];

export function addShape(items: readonly Item[], frame: Frame): Item[] {
  const number = items.length + 1;
  return [...items, { id: `layer-${number}`, kind: 'shape', name: `Shape ${number}`, frame }];
}

export function addCopies(
  items: readonly Item[],
  copies: readonly { id: string; initial: Frame }[]
): Item[] {
  let count = items.length;
  return items.flatMap(item => {
    const copy = copies.find(({ id }) => id === item.id);
    if (!copy) return [item];
    count += 1;
    const behind = {
      ...item,
      id: `layer-${count}`,
      name: `${item.name} copy`,
      frame: copy.initial,
    };
    return [behind, item];
  });
}
