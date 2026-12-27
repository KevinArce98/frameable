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

  it('draws nothing for a drag that the limits leave without a size', () => {
    const { drag, onDraw } = setup({ defaultSize, constraints: { maxWidth: 0 } });
    drag([0, 0], [50, 50]);
    expect(onDraw).not.toHaveBeenCalled();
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

  it('draws again for a click that follows a drawing, or that slips below the threshold', () => {
    const { drag } = setup({ defaultSize, dragThreshold: 20 });
    expect(drag([0, 0], [50, 50])).toEqual(frame(0, 0, 50, 50));
    expect(drag([10, 10], [25, 15])).toEqual(frame(10, 10, 80, 40));
  });
});

describe('a minimum size', () => {
  const defaultSize = { width: 80, height: 40 };

  it('drops a drawing with a short side, on the screen, and does not preview it', async () => {
    const { element, drag, onDraw, state } = setup({ sizeThreshold: 10, defaultSize }, 2);
    pointer(element, 'down', 0, 0);
    pointer(element, 'move', 200, 8);
    await nextFrame();
    expect(state()).toMatchObject({ isActive: true, frame: null });
    pointer(element, 'move', 200, 10);
    await nextFrame();
    expect(state().frame).toEqual(frame(0, 0, 100, 5));
    pointer(element, 'up', 200, 8);
    expect(onDraw).not.toHaveBeenCalled();
    expect(drag([0, 0], [10, 10])).toEqual(frame(0, 0, 5, 5));
  });

  it('drops a thin drawing, which is no click either', () => {
    const { drag, onDraw } = setup({ sizeThreshold: 10, defaultSize });
    drag([0, 0], [200, 4]);
    drag([0, 0], [4, 200]);
    drag([200, 4], [0, 0]);
    drag([4, 200], [0, 0]);
    expect(onDraw).not.toHaveBeenCalled();
  });

  it('goes by where the pointer went, not by what the limits and the grid make of it', () => {
    const constraints = { minWidth: 30, minHeight: 30 };
    const { drag, onDraw } = setup({ sizeThreshold: 10, constraints });
    drag([0, 0], [6, 6]);
    drag([0, 0], [200, 4]);
    expect(onDraw).not.toHaveBeenCalled();
    expect(drag([0, 0], [12, 12])).toEqual(frame(0, 0, 30, 30));
    const onGrid = setup({ sizeThreshold: 10, defaultSize, snap: snapToGrid(100) });
    expect(onGrid.drag([140, 140], [144, 144])).toEqual(frame(100, 100, 80, 40));
    expect(onGrid.drag([140, 140], [260, 260])).toEqual(frame(100, 100, 200, 200));
  });

  it('counts the whole side with Alt, and the square with Shift', () => {
    const { drag } = setup({ sizeThreshold: 10 });
    expect(drag([50, 50], [56, 56], { altKey: true })).toEqual(frame(44, 44, 12, 12));
    expect(drag([50, 50], [90, 52], { shiftKey: true })).toEqual(frame(50, 50, 40, 40));
    const wide = setup({ sizeThreshold: 10, constraints: { aspectRatio: 2 } });
    expect(wide.drag([0, 0], [40, 2])).toEqual(frame(0, 0, 40, 20));
    const plain = setup({ sizeThreshold: 10, modifiers: false });
    plain.drag([50, 50], [90, 52], { shiftKey: true });
    expect(plain.onDraw).not.toHaveBeenCalled();
  });

  it('takes a slip of the pointer for a click', () => {
    const { drag, onDraw } = setup({ sizeThreshold: 10, defaultSize });
    expect(drag([20, 20], [26, 24])).toEqual(frame(20, 20, 80, 40));
    expect(onDraw).toHaveBeenCalledOnce();
    const plain = setup({ sizeThreshold: 10 });
    plain.drag([20, 20], [26, 24]);
    expect(plain.onDraw).not.toHaveBeenCalled();
    const wide = setup({ sizeThreshold: 10, defaultSize, constraints: { aspectRatio: 4 } });
    expect(wide.drag([20, 20], [22, 29])).toEqual(frame(20, 20, 80, 40));
  });

  it.each([1 / 3, 0.67, 1.1, 1.5, 3])('takes a drawing of exactly that size at zoom %s', zoom => {
    for (let from = 0; from < 40; from += 1) {
      const { drag } = setup({ sizeThreshold: 10, defaultSize }, zoom);
      expect(drag([from, from], [from + 10, from + 10])?.width).toBeCloseTo(10 / zoom);
    }
  });

  it('drops what the bounds, an obstacle or a snap leave too thin', () => {
    const bounds = frame(0, 0, 100, 100);
    const obstacles = [frame(46, 0, 50, 200)];
    for (const [options, from] of [
      [{ constraints: { bounds } }, 97],
      [{ constraints: { obstacles } }, 40],
      [{ snap: snapToFrames([frame(47, 300, 50, 50)]), snapThreshold: 8 }, 40],
    ] as const) {
      const { drag, onDraw } = setup({ sizeThreshold: 10, defaultSize, ...options });
      drag([from, 20], [from + 14, 60]);
      expect(onDraw).not.toHaveBeenCalled();
    }
  });

  it('does not take a drawing that goes back to where it started for a click', async () => {
    const { element, onDraw } = setup({ sizeThreshold: 10, defaultSize });
    pointer(element, 'down', 0, 0);
    pointer(element, 'move', 50, 50);
    await nextFrame();
    pointer(element, 'up', 4, 4);
    expect(onDraw).not.toHaveBeenCalled();
  });
});

it('is active from the first movement to the release, also while the frame is flat', async () => {
  const { element, state } = setup();
  pointer(element, 'down', 0, 0);
  expect(state().isActive).toBe(false);
  pointer(element, 'move', 50, 0);
  expect(state().isActive).toBe(true);
  await nextFrame();
  expect(state()).toMatchObject({ isActive: true, frame: null });
  pointer(element, 'up', 50, 0);
  expect(state().isActive).toBe(false);
});

it('reports only what changes, the guides too', async () => {
  let position = 40;
  const { element, state } = setup({
    snap: (candidate, { kind }) =>
      kind === 'resize'
        ? { frame: { ...candidate, width: 40, height: 40 }, guides: [{ axis: 'x', position }] }
        : null,
  });
  pointer(element, 'down', 0, 0);
  pointer(element, 'move', 41, 41);
  await nextFrame();
  const drawing = state();
  expect(drawing.frame).toEqual(frame(0, 0, 40, 40));
  pointer(element, 'move', 42, 42);
  await nextFrame();
  expect(state()).toBe(drawing);
  position = 44;
  pointer(element, 'move', 41, 41);
  await nextFrame();
  expect(state().guides).toEqual([{ axis: 'x', position: 44 }]);
  pointer(element, 'up', 41, 41);
});

it('does not take a press whose release got lost for a click', () => {
  const { element, onDraw } = setup({ defaultSize: { width: 80, height: 40 } });
  pointer(element, 'down', 50, 60, { pointerType: 'mouse', buttons: 1 });
  pointer(element, 'move', 90, 90, { pointerType: 'mouse', buttons: 0 });
  pointer(element, 'move', 95, 90, { pointerType: 'mouse', buttons: 0 });
  expect(onDraw).not.toHaveBeenCalled();
});

it('drops a drawing whose release got lost when the next press comes', async () => {
  const { element, onDraw, state } = setup();
  const press = { isPrimary: true, pointerType: 'touch' };
  pointer(element, 'down', 0, 0, { ...press, pointerId: 1 });
  pointer(element, 'move', 50, 50, { ...press, pointerId: 1 });
  await nextFrame();
  pointer(element, 'down', 100, 100, { ...press, pointerId: 2 });
  expect(state()).toEqual(IDLE_DRAW);
  pointer(element, 'up', 160, 140, { ...press, pointerId: 2 });
  expect(onDraw).toHaveBeenCalledExactlyOnceWith(frame(100, 100, 60, 40));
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
