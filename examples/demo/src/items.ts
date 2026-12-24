import type { Frame, Warp } from 'frameable-core';

export type Item = {
  id: string;
  kind: 'card' | 'image' | 'note';
  name: string;
  frame: Frame;
  warp?: Warp;
};

export const MIN_SIZE = 48;

export const EMPTY_FRAME: Frame = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };

export const ARTBOARD: Frame = { x: 48, y: 48, width: 672, height: 504, rotation: 0 };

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
