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

export const NEW_SHAPE = { width: 160, height: 120 };

function nextNumber(items: readonly Item[]): number {
  const numbers = items.map(({ id }) => Number(/\d+$/.exec(id)?.[0] ?? 0));
  return Math.max(items.length, ...numbers) + 1;
}

export function addShape(items: readonly Item[], frame: Frame): Item[] {
  const number = nextNumber(items);
  return [...items, { id: `layer-${number}`, kind: 'shape', name: `Shape ${number}`, frame }];
}

export function addCopies(
  items: readonly Item[],
  copies: readonly { id: string; initial: Frame }[]
): Item[] {
  let number = nextNumber(items);
  return items.flatMap(item => {
    const copy = copies.find(({ id }) => id === item.id);
    if (!copy) return [item];
    const id = `layer-${number}`;
    number += 1;
    return [{ ...item, id, name: `${item.name} copy`, frame: copy.initial }, item];
  });
}

const COPY_OFFSET = 24;

export function duplicated(items: readonly Item[], ids: readonly string[]): Item[] {
  const first = nextNumber(items);
  return items
    .filter(({ id }) => ids.includes(id))
    .map((item, index) => ({
      ...item,
      id: `layer-${first + index}`,
      name: `${item.name} copy`,
      frame: {
        ...item.frame,
        x: item.frame.x + COPY_OFFSET,
        y: item.frame.y + COPY_OFFSET,
      },
    }));
}

export function movedTo(
  end: 'front' | 'back',
  items: readonly Item[],
  ids: readonly string[]
): Item[] {
  const moved = items.filter(({ id }) => ids.includes(id));
  const rest = items.filter(({ id }) => !ids.includes(id));
  return end === 'front' ? [...rest, ...moved] : [...moved, ...rest];
}
