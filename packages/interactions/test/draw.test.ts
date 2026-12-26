import { describe, expect, it, vi } from 'vitest';
import { snapToFrames, snapToGrid } from 'frameable-core';
import type { Frame } from 'frameable-core';
import { IDLE_DRAW, createDrawController, createSurface } from '../src';
import type { DrawOptions, DrawState } from '../src';
import { elementWith, key, nextFrame, pointer } from './helpers';

function setup(overrides: Partial<DrawOptions> = {}, zoom = 1) {
  let state: DrawState = IDLE_DRAW;
  const onDraw = vi.fn<(frame: Frame) => void>();
  const surface = createSurface({ element: () => null, viewport: () => ({ zoom }) });
  const controller = createDrawController({
    options: () => ({ onDraw, ...overrides }),
    surface: () => surface,
    setState: next => {
      state = next;
    },
  });
  const element = elementWith({
    pointerdown: controller.pointerDownCapture,
    pointermove: controller.pointerMove,
    pointerup: controller.pointerUp,
    pointercancel: controller.pointerCancel,
  });
  const drag = (from: [number, number], to: [number, number], init: PointerEventInit = {}) => {
    pointer(element, 'down', ...from, init);
    pointer(element, 'up', ...to, init);
    return onDraw.mock.lastCall?.[0];
  };
  return { element, controller, onDraw, drag, state: () => state };
}

const frame = (x: number, y: number, width: number, height: number): Frame => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

describe('createDrawController', () => {
  it('shows the frame while drawing and hands it over at the end', async () => {
    const { element, onDraw, state } = setup({}, 2);
    pointer(element, 'down', 20, 40);
    expect(state().frame).toBeNull();
    pointer(element, 'move', 120, 100);
    await nextFrame();
    expect(state().frame).toEqual(frame(10, 20, 50, 30));
    expect(onDraw).not.toHaveBeenCalled();
    pointer(element, 'up', 140, 100);
    expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame(10, 20, 60, 30));
    expect(state()).toEqual(IDLE_DRAW);
  });

  it('starts at the edge of an obstacle and stops at the next one', () => {
    const obstacles = [frame(100, 100, 100, 100), frame(300, 0, 50, 400)];
    const { drag } = setup({ constraints: { obstacles } });
    expect(drag([190, 150], [400, 260])).toEqual(frame(200, 150, 100, 110));
    expect(drag([20, 20], [80, 90])).toEqual(frame(20, 20, 60, 70));
  });

  it('draws in every direction, always with a positive size', () => {
    const { drag } = setup();
    expect(drag([100, 100], [40, 160])).toEqual(frame(40, 100, 60, 60));
    expect(drag([100, 100], [40, 70])).toEqual(frame(40, 70, 60, 30));
    expect(drag([100, 100], [150, 70])).toEqual(frame(100, 70, 50, 30));
  });

  it('draws a square with Shift and from the center with Alt', () => {
    const { drag } = setup();
    expect(drag([100, 100], [160, 130], { shiftKey: true })).toEqual(frame(100, 100, 60, 60));
    expect(drag([100, 100], [40, 130], { shiftKey: true })).toEqual(frame(40, 100, 60, 60));
    expect(drag([100, 100], [130, 120], { altKey: true })).toEqual(frame(70, 80, 60, 40));
  });

  it('snaps both corners, unless Ctrl is held', () => {
    const { drag } = setup({ snap: snapToGrid(10) });
    expect(drag([12, 18], [47, 61])).toEqual(frame(10, 20, 40, 40));
    expect(drag([12, 18], [47, 61], { ctrlKey: true })).toEqual(frame(12, 18, 35, 43));
    const aligned = setup({ snap: snapToFrames([frame(200, 0, 50, 50)]) });
    expect(aligned.drag([100, 100], [198, 180])).toEqual(frame(100, 100, 100, 80));
    expect(aligned.drag([300, 100], [252, 180])).toEqual(frame(250, 100, 50, 80));
  });

  it('respects the size limits and follows the pointer into the bounds', () => {
    const { drag } = setup({ constraints: { minWidth: 40, bounds: frame(0, 0, 200, 200) } });
    expect(drag([50, 50], [60, 90])).toEqual(frame(50, 50, 40, 40));
    expect(drag([150, 150], [300, 260])).toEqual(frame(150, 150, 50, 50));
    expect(drag([-80, 20], [60, 90])).toEqual(frame(0, 20, 60, 70));
  });

  it('draws nothing after a click, a cancel or an empty drag', () => {
    const { element, drag, onDraw } = setup();
    drag([10, 10], [10, 10]);
    drag([10, 10], [60, 10]);
    pointer(element, 'down', 10, 10);
    pointer(element, 'move', 60, 60);
    key(window, 'Escape');
    pointer(element, 'up', 60, 60);
    expect(onDraw).not.toHaveBeenCalled();
  });

  it('keeps the press from what is under it, and a second finger from the drawing', () => {
    const { element, onDraw } = setup();
    const onSurface = vi.fn();
    const parent = document.createElement('div');
    parent.addEventListener('pointerdown', onSurface);
    parent.append(element);
    expect(pointer(element, 'down', 10, 10).defaultPrevented).toBe(true);
    pointer(element, 'down', 90, 90, { pointerId: 2 });
    pointer(element, 'up', 60, 60);
    expect(onSurface).not.toHaveBeenCalled();
    expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame(10, 10, 50, 50));
  });

  it('lets the press through when disabled or with another button', () => {
    const { element, onDraw } = setup({ disabled: true });
    expect(pointer(element, 'down', 10, 10).defaultPrevented).toBe(false);
    pointer(element, 'up', 60, 60);
    const right = setup();
    expect(pointer(right.element, 'down', 10, 10, { button: 2 }).defaultPrevented).toBe(false);
    expect(onDraw).not.toHaveBeenCalled();
  });
});

describe('a click with a default size', () => {
  const defaultSize = { width: 80, height: 40 };

  it('draws at the press, on the grid and inside the bounds', () => {
    const { drag } = setup({ defaultSize, snap: snapToGrid(10) });
    expect(drag([102, 51], [102, 51])).toEqual(frame(100, 50, 80, 40));
    const inside = setup({ defaultSize, constraints: { bounds: frame(0, 0, 200, 200) } });
    expect(inside.drag([190, 190], [190, 190])).toEqual(frame(120, 160, 80, 40));
  });

  it('draws once for a drag, and nothing after Escape or without a size', () => {
    const { drag, element, onDraw } = setup({ defaultSize });
    drag([0, 0], [50, 50]);
    expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame(0, 0, 50, 50));
    pointer(element, 'down', 0, 0);
    key(window, 'Escape');
    pointer(element, 'up', 0, 0);
    expect(onDraw).toHaveBeenCalledOnce();
    const plain = setup();
    plain.drag([5, 5], [5, 5]);
    expect(plain.onDraw).not.toHaveBeenCalled();
  });
});

it('is active from the first movement to the release, also while the frame is flat', async () => {
  const { element, state } = setup();
  pointer(element, 'down', 0, 0);
  expect(state().isActive).toBe(false);
  pointer(element, 'move', 50, 0);
  await nextFrame();
  expect(state()).toMatchObject({ isActive: true, frame: null });
  pointer(element, 'up', 50, 0);
  expect(state().isActive).toBe(false);
});

it('draws over the controls of a disabled frame, as over those of any other', () => {
  const { element, onDraw } = setup();
  const layer = document.createElement('div');
  layer.dataset.frameable = 'move';
  layer.dataset.frameableDisabled = '';
  const field = document.createElement('textarea');
  layer.append(field);
  element.append(layer);
  pointer(field, 'down', 0, 0);
  pointer(field, 'up', 50, 40);
  expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame(0, 0, 50, 40));
});
