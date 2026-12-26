import { describe, expect, it } from 'vitest';
import {
  apply,
  clampViewport,
  clampZoom,
  fitViewport,
  fromViewport,
  interpolateViewport,
  revealViewport,
  screenToSurface,
  visibleFrame,
  zoomAround,
} from '../src';
import { surfaceToScreen } from '../src/matrix';
import type { Frame, Viewport } from '../src';

const frame = (x: number, y: number, width: number, height: number, rotation = 0): Frame => ({
  x,
  y,
  width,
  height,
  rotation,
});

describe('clampZoom', () => {
  it('keeps a zoom inside the default and the given limits', () => {
    expect([0.01, 1, 50].map(zoom => clampZoom(zoom))).toEqual([0.1, 1, 8]);
    expect([0.1, 1, 50].map(zoom => clampZoom(zoom, { minZoom: 0.5, maxZoom: 2 }))).toEqual([
      0.5, 1, 2,
    ]);
  });
});

describe('zoomAround', () => {
  it.each<Viewport>([{}, { zoom: 0.5 }, { zoom: 3, pan: { x: -120, y: 45 } }])(
    'keeps the content under the anchor in place from %j',
    viewport => {
      const anchor = { x: 310, y: 170 };
      const content = screenToSurface(anchor, fromViewport(viewport));
      const next = zoomAround(viewport, 2.5, anchor);
      const moved = surfaceToScreen(content, fromViewport(next));
      expect(next.zoom).toBe(2.5);
      expect(moved.x).toBeCloseTo(anchor.x);
      expect(moved.y).toBeCloseTo(anchor.y);
    }
  );
});

describe('fitViewport', () => {
  const size = { width: 800, height: 600 };

  it('centers a frame and fills the tighter axis', () => {
    const viewport = fitViewport(frame(100, 100, 400, 100), size, { padding: 40 });
    expect(viewport?.zoom).toBeCloseTo(1.8);
    const middle = apply(fromViewport(viewport ?? {}), { x: 300, y: 150 });
    expect(middle.x).toBeCloseTo(400);
    expect(middle.y).toBeCloseTo(300);
  });

  it('covers several frames, rotated ones included', () => {
    const viewport = fitViewport([frame(0, 0, 100, 100), frame(300, 0, 200, 100, 90)], size);
    const topLeft = apply(fromViewport(viewport ?? {}), { x: 0, y: -50 });
    const bottomRight = apply(fromViewport(viewport ?? {}), { x: 450, y: 150 });
    expect(topLeft.x).toBeCloseTo(0);
    expect(bottomRight.x).toBeCloseTo(800);
    expect(topLeft.y).toBeGreaterThanOrEqual(0);
    expect(bottomRight.y).toBeLessThanOrEqual(600);
  });

  it('respects the limits, also with an empty frame or no room left', () => {
    expect(fitViewport(frame(0, 0, 10, 10), size)?.zoom).toBe(8);
    expect(fitViewport(frame(0, 0, 10, 10), size, { maxZoom: 1 })?.zoom).toBe(1);
    expect(fitViewport(frame(5, 5, 0, 0), size, { maxZoom: 2 })).toEqual({
      zoom: 2,
      pan: { x: 390, y: 290 },
    });
    expect(fitViewport(frame(0, 0, 100, 100), size, { padding: 500 })?.zoom).toBe(0.1);
  });

  it('has nothing to fit without frames', () => {
    expect(fitViewport([], size)).toBeNull();
  });
});

describe('clampViewport', () => {
  const size = { width: 400, height: 300 };
  const bounds = frame(0, 0, 1000, 200);

  it('keeps the view inside the bounds and centers an axis with room to spare', () => {
    const clamp = (x: number) => clampViewport({ zoom: 1, pan: { x, y: 999 } }, size, bounds).pan;
    expect(clamp(50)).toEqual({ x: 0, y: 50 });
    expect(clamp(-300)).toEqual({ x: -300, y: 50 });
    expect(clamp(-900)).toEqual({ x: -600, y: 50 });
  });

  it('follows the zoom and the origin of the bounds', () => {
    const shifted = frame(-100, 50, 500, 400);
    const viewport = { zoom: 2, pan: { x: 999, y: -999 } };
    expect(clampViewport(viewport, size, shifted)).toEqual({ zoom: 2, pan: { x: 200, y: -600 } });
  });
});

describe('interpolateViewport', () => {
  const from = { zoom: 1, pan: { x: 0, y: 0 } };

  it('starts and ends at the given viewports', () => {
    const to = { zoom: 4, pan: { x: -300, y: 80 } };
    expect(interpolateViewport(from, to, 0)).toEqual(from);
    expect(interpolateViewport(from, to, 1)).toBe(to);
    expect(interpolateViewport(from, to, 0.5).zoom).toBeCloseTo(2);
  });

  it('keeps the anchor of a zoom in place all the way', () => {
    const anchor = { x: 120, y: 70 };
    const to = zoomAround(from, 5, anchor);
    for (const progress of [0.2, 0.5, 0.9]) {
      const viewport = interpolateViewport(from, to, progress);
      const expected = zoomAround(from, viewport.zoom, anchor);
      expect(viewport.pan.x).toBeCloseTo(expected.pan.x);
      expect(viewport.pan.y).toBeCloseTo(expected.pan.y);
    }
  });

  it('moves evenly when the zoom stays the same', () => {
    const to = { zoom: 1, pan: { x: 100, y: -40 } };
    expect(interpolateViewport(from, to, 0.25).pan).toEqual({ x: 25, y: -10 });
  });
});

describe('visibleFrame', () => {
  it('is the part of the surface on screen', () => {
    expect(visibleFrame({}, { width: 800, height: 600 })).toEqual({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
      rotation: 0,
    });
    expect(visibleFrame({ zoom: 2, pan: { x: -100, y: 40 } }, { width: 800, height: 600 })).toEqual(
      { x: 50, y: -20, width: 400, height: 300, rotation: 0 }
    );
  });
});

describe('revealViewport', () => {
  const size = { width: 800, height: 600 };
  const at = (x: number, y: number, width = 100, height = 50) => ({
    x,
    y,
    width,
    height,
    rotation: 0,
  });

  it('keeps the view when the frame is already visible', () => {
    const viewport = { zoom: 2, pan: { x: 10, y: 20 } };
    expect(revealViewport(viewport, size, at(0, 0))).toEqual(viewport);
    expect(revealViewport(viewport, size, [])).toEqual(viewport);
  });

  it.each([
    [at(-50, 10), {}, { x: 50, y: 0 }],
    [at(750, 580), {}, { x: -50, y: -30 }],
    [at(750, 10), { padding: 20 }, { x: -70, y: 10 }],
    [at(500, 10), { padding: { right: 320 } }, { x: -120, y: 0 }],
  ])('moves the least to show %o with %o', (target, options, pan) => {
    expect(revealViewport({}, size, target, options)).toEqual({ zoom: 1, pan });
  });

  it('works in screen pixels at any zoom', () => {
    const viewport = { zoom: 2, pan: { x: 0, y: 0 } };
    expect(revealViewport(viewport, size, at(400, 0)).pan).toEqual({ x: -200, y: 0 });
  });

  it('fills the view with a frame that is larger than it', () => {
    expect(revealViewport({}, size, at(-100, 700, 1000, 50)).pan).toEqual({ x: 0, y: -150 });
    expect(revealViewport({}, size, at(200, 0, 1000, 50)).pan).toEqual({ x: -200, y: 0 });
  });

  it('includes the corners of a rotated frame and every frame of a list', () => {
    const turned = { ...at(0, 100, 100, 100), rotation: 45 };
    expect(revealViewport({}, size, turned).pan.x).toBeCloseTo(50 * Math.SQRT2 - 50);
    expect(revealViewport({}, size, [at(-20, 0), at(0, -30)]).pan).toEqual({ x: 20, y: 30 });
  });
});

it('fits a frame between panels of different sizes', () => {
  const square = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
  const padding = { left: 100, right: 300, top: 50 };
  const viewport = fitViewport(square, { width: 800, height: 450 }, { padding });
  expect(viewport).toEqual({ zoom: 4, pan: { x: 100, y: 50 } });
});
