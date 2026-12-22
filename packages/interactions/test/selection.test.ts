import { expect, it } from 'vitest';
import type { Frame } from 'frameable-core';
import { createSelectionController, createSurface } from '../src';
import { elementWith, nextFrame, pointer } from './helpers';

const items: { id: string; frame: Frame }[] = [
  { id: 'a', frame: { x: 10, y: 10, width: 40, height: 40, rotation: 0 } },
  { id: 'b', frame: { x: 100, y: 10, width: 40, height: 40, rotation: 0 } },
];

it('sweeps a marquee over a scaled surface', async () => {
  let selected: string[] = [];
  let marquee: Frame | null = null;
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom: 2 }),
  });
  const controller = createSelectionController({
    options: () => ({
      items,
      selected,
      getFrame: item => item.frame,
      onChange: ids => {
        selected = ids;
      },
    }),
    surface: () => surface,
    setState: next => {
      marquee = next;
    },
  });
  const element = elementWith({
    pointerdown: controller.pointerDown,
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    pointercancel: controller.pointerCancel,
  });
  pointer(element, 'down', 0, 0);
  pointer(element, 'move', 120, 120);
  await nextFrame();
  expect(marquee).toMatchObject({ width: 60, height: 60 });
  expect(selected).toEqual(['a']);
  pointer(element, 'up', 240, 120);
  expect(marquee).toBeNull();
  expect(selected).toEqual(['a', 'b']);
});
